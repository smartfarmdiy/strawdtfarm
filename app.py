import cv2
import supervision as sv
from ultralytics import YOLO
import numpy as np
from flask import Flask, render_template, request, jsonify, Response, g
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from werkzeug.utils import secure_filename
import os
import time
import logging
import threading
import base64
import jwt
from functools import wraps

app = Flask(__name__)
logging.basicConfig(level=logging.INFO)

# ============= SECURITY CONFIGURATION =============
# Supabase JWT Secret - Get from environment variable
SUPABASE_JWT_SECRET = os.environ.get('SUPABASE_JWT_SECRET', '')
SUPABASE_URL = os.environ.get('SUPABASE_URL', '')

# File upload limits
MAX_IMAGE_SIZE = 10 * 1024 * 1024  # 10MB
MAX_VIDEO_SIZE = 100 * 1024 * 1024  # 100MB
ALLOWED_IMAGE_EXTENSIONS = {'jpg', 'jpeg', 'png', 'webp'}
ALLOWED_VIDEO_EXTENSIONS = {'mp4', 'avi', 'webm', 'mov'}
ALLOWED_IMAGE_MIMES = {'image/jpeg', 'image/png', 'image/webp'}
ALLOWED_VIDEO_MIMES = {'video/mp4', 'video/x-msvideo', 'video/webm', 'video/quicktime'}

# Rate limiting
limiter = Limiter(
    key_func=get_remote_address,
    app=app,
    default_limits=["200 per day", "50 per hour"],
    storage_uri="memory://"
)

# ============= SECURITY HEADERS =============
@app.after_request
def set_security_headers(response):
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['X-XSS-Protection'] = '1; mode=block'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['Content-Security-Policy'] = "default-src 'self'"
    return response

# ============= CORS CONFIGURATION =============

def _origin_allowed(origin: str, allowed: list[str]) -> bool:
    """Simple allowlist matcher with support for '*' and '*.domain.tld' patterns."""
    if not origin:
        return False

    allowed = [a.strip() for a in allowed if a and a.strip()]
    if '*' in allowed:
        return True

    if origin in allowed:
        return True

    # Support patterns like '*.lovable.app'
    for a in allowed:
        if a.startswith('*.'):
            suffix = a[1:]  # '.lovable.app'
            if origin.endswith(suffix):
                return True

    return False


@app.after_request
def add_cors_headers(response):
    # Allow requests from your frontend domains
    allowed_origins = os.environ.get(
        'ALLOWED_ORIGINS',
        'http://localhost:5173,http://localhost:3000'
    ).split(',')

    origin = request.headers.get('Origin')
    if _origin_allowed(origin, allowed_origins):
        response.headers['Access-Control-Allow-Origin'] = origin

    response.headers['Vary'] = 'Origin'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type,Authorization'
    response.headers['Access-Control-Allow-Methods'] = 'GET,POST,OPTIONS'
    response.headers['Access-Control-Allow-Credentials'] = 'true'
    return response

# ============= JWT AUTHENTICATION =============
def require_auth(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        # Skip auth for OPTIONS requests (CORS preflight)
        if request.method == 'OPTIONS':
            return jsonify({'status': 'ok'}), 200
        
        auth_header = request.headers.get('Authorization', '')
        if not auth_header.startswith('Bearer '):
            logging.warning(f"Missing or invalid auth header from {get_remote_address()}")
            return jsonify({'error': 'No authentication token provided'}), 401
        
        token = auth_header.replace('Bearer ', '')
        
        if not SUPABASE_JWT_SECRET:
            logging.error("SUPABASE_JWT_SECRET not configured")
            return jsonify({'error': 'Server authentication not configured'}), 500
        
        try:
            # Decode and validate JWT token
            decoded = jwt.decode(
                token, 
                SUPABASE_JWT_SECRET, 
                algorithms=['HS256'],
                audience='authenticated'
            )
            g.user_id = decoded.get('sub')
            if not g.user_id:
                return jsonify({'error': 'Invalid token: missing user ID'}), 401
        except jwt.ExpiredSignatureError:
            logging.warning(f"Expired token from {get_remote_address()}")
            return jsonify({'error': 'Token has expired'}), 401
        except jwt.InvalidTokenError as e:
            logging.warning(f"Invalid token from {get_remote_address()}: {str(e)}")
            return jsonify({'error': 'Invalid authentication token'}), 401
        
        return f(*args, **kwargs)
    return decorated_function

def optional_auth(f):
    """Decorator for endpoints that can work with or without auth"""
    @wraps(f)
    def decorated_function(*args, **kwargs):
        auth_header = request.headers.get('Authorization', '')
        g.user_id = None
        
        if auth_header.startswith('Bearer ') and SUPABASE_JWT_SECRET:
            token = auth_header.replace('Bearer ', '')
            try:
                decoded = jwt.decode(
                    token, 
                    SUPABASE_JWT_SECRET, 
                    algorithms=['HS256'],
                    audience='authenticated'
                )
                g.user_id = decoded.get('sub')
            except jwt.InvalidTokenError:
                pass  # Continue without auth
        
        return f(*args, **kwargs)
    return decorated_function

# ============= INPUT VALIDATION =============
def validate_file_size(file, max_size):
    """Check file size without consuming the file stream"""
    file.seek(0, os.SEEK_END)
    size = file.tell()
    file.seek(0)
    return size <= max_size

def validate_file_extension(filename, allowed_extensions):
    """Validate file extension"""
    if not filename or '.' not in filename:
        return False
    ext = filename.rsplit('.', 1)[1].lower()
    return ext in allowed_extensions

def validate_image_magic(file):
    """Check image magic bytes to verify file type"""
    header = file.read(12)
    file.seek(0)
    
    # JPEG: FFD8FF
    if header[:3] == b'\xff\xd8\xff':
        return True
    # PNG: 89504E47
    if header[:4] == b'\x89PNG':
        return True
    # WebP: RIFF....WEBP
    if header[:4] == b'RIFF' and header[8:12] == b'WEBP':
        return True
    
    return False

def validate_video_magic(file):
    """Check video magic bytes to verify file type"""
    header = file.read(12)
    file.seek(0)
    
    # MP4/MOV: ftyp
    if header[4:8] == b'ftyp':
        return True
    # AVI: RIFF....AVI
    if header[:4] == b'RIFF' and header[8:12] == b'AVI ':
        return True
    # WebM: 1A45DFA3
    if header[:4] == b'\x1a\x45\xdf\xa3':
        return True
    
    return False

def sanitize_filename(filename):
    """Sanitize filename to prevent path traversal"""
    if not filename:
        return None
    
    # Use werkzeug's secure_filename
    safe_name = secure_filename(filename)
    
    # Additional checks
    if not safe_name or safe_name == '':
        return None
    if '..' in safe_name or '/' in safe_name or '\\' in safe_name:
        return None
    
    # Add timestamp to prevent overwrites
    timestamp = int(time.time() * 1000)
    name, ext = os.path.splitext(safe_name)
    return f"{name}_{timestamp}{ext}"

# Load the YOLO model
model_path = "best.pt"
if not os.path.exists(model_path):
    logging.error(f"Model file '{model_path}' not found in the current directory.")
    model = None
else:
    try:
        model = YOLO(model_path)
        logging.info("YOLO model loaded successfully.")
        dummy_input = np.zeros((640, 640, 3), dtype=np.uint8)
        model.predict(dummy_input, verbose=False)
        logging.info("Model validation successful.")
    except Exception as e:
        logging.error(f"Failed to load or validate YOLO model: {e}")
        model = None

class_names = ['Anthracnose Fruit Rot', 'Gray Mold', 'Powdery Mildew Fruit', 'Powdery Mildew Leaf', 'Ripe', 'Unripe', 'Rotten']

# Initialize annotators
box_annotator = sv.BoxAnnotator()
label_annotator = sv.LabelAnnotator()

# Directories for uploads and static files
UPLOAD_FOLDER = 'static/uploads'
STATIC_FOLDER = 'static'
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
app.config['UPLOAD_FOLDER'] = UPLOAD_FOLDER
app.config['MAX_CONTENT_LENGTH'] = MAX_VIDEO_SIZE  # Global max upload size

# User-specific state storage for session isolation
user_sessions = {}
user_sessions_lock = threading.Lock()

def get_user_session(user_id):
    """Get or create a user-specific session"""
    if not user_id:
        user_id = 'anonymous'
    
    with user_sessions_lock:
        if user_id not in user_sessions:
            user_sessions[user_id] = {
                'frame': None,
                'video_path': None,
                'cumulative_counts': {name: 0 for name in class_names},
                'camera_counts': {name: 0 for name in class_names},
                'final_percentages': {name: 0 for name in class_names},
                'video_processing_complete': False,
                'lock': threading.Lock(),
                'counts_lock': threading.Lock(),
                'camera_lock': threading.Lock()
            }
        return user_sessions[user_id]

# Legacy shared state (for backwards compatibility)
frame = None
video_path = None
cumulative_counts = {name: 0 for name in class_names}
camera_counts_data = {name: 0 for name in class_names}
final_percentages = {name: 0 for name in class_names}
lock = threading.Lock()
counts_lock = threading.Lock()
camera_lock = threading.Lock()
video_processing_complete = False

def process_video():
    global frame, video_path, cumulative_counts, final_percentages, video_processing_complete
    while True:
        if video_path is None:
            time.sleep(0.1)
            continue
        
        logging.info(f"Processing video: {video_path}")
        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            logging.error(f"Error: Could not open video {video_path}")
            video_path = None
            continue
        
        width, height = 640, 480
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
        
        frame_count = 0
        video_processing_complete = False
        
        while True:
            ret, current_frame = cap.read()
            if not ret:
                logging.info("End of video or read error")
                break
            
            current_frame = cv2.resize(current_frame, (width, height))
            frame_count += 1
            
            try:
                results = model(current_frame, verbose=False)[0]
                detections = sv.Detections.from_ultralytics(results)
            except Exception as e:
                logging.error(f"Model prediction failed: {e}")
                continue
            
            frame_counts = {name: 0 for name in class_names}
            if detections.class_id is not None and len(detections.class_id) > 0:
                for class_id in detections.class_id:
                    class_name = model.names[class_id]
                    if class_name in frame_counts:
                        frame_counts[class_name] += 1
                        with counts_lock:
                            cumulative_counts[class_name] += 1
            
            annotated_frame = box_annotator.annotate(scene=current_frame, detections=detections)
            annotated_frame = label_annotator.annotate(scene=annotated_frame, detections=detections)
            
            with lock:
                frame = annotated_frame.copy()
            
            time.sleep(0.033)
        
        cap.release()
        logging.info(f"Video processing complete: {frame_count} frames processed")
        
        with counts_lock:
            total = sum(cumulative_counts.values())
            final_percentages = {name: (count / total * 100) if total > 0 else 0 for name, count in cumulative_counts.items()}
            logging.info(f"Final percentages: {final_percentages}")
            cumulative_counts = {name: 0 for name in class_names}
        
        try:
            if video_path and os.path.exists(video_path):
                os.remove(video_path)
        except Exception as e:
            logging.error(f"Failed to remove video file: {e}")
        video_path = None
        video_processing_complete = True

def generate_frames():
    while True:
        with lock:
            if frame is None:
                time.sleep(0.01)
                continue
            try:
                ret, buffer = cv2.imencode('.jpg', frame, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
                if not ret:
                    logging.error("Failed to encode frame to JPEG")
                    continue
                frame_bytes = buffer.tobytes()
                yield (b'--frame\r\n'
                       b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
            except Exception as e:
                logging.error(f"Error encoding frame: {e}")
                continue
            time.sleep(0.01)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/health')
def health():
    """Health check endpoint for monitoring"""
    return jsonify({
        'status': 'healthy',
        'model_loaded': model is not None
    })

@app.route('/upload_image', methods=['POST', 'OPTIONS'])
@limiter.limit("10 per minute")
@optional_auth
def upload_image():
    if request.method == 'OPTIONS':
        return jsonify({'status': 'ok'}), 200
    
    if 'image' not in request.files:
        return jsonify({'error': 'No image uploaded'}), 400
    
    file = request.files['image']
    if file.filename == '':
        return jsonify({'error': 'No image selected'}), 400
    
    if not model:
        return jsonify({'error': 'Model not loaded'}), 503
    
    # Validate file extension
    if not validate_file_extension(file.filename, ALLOWED_IMAGE_EXTENSIONS):
        return jsonify({'error': 'Unsupported image format. Use JPG, PNG, or WebP'}), 400
    
    # Validate file size
    if not validate_file_size(file, MAX_IMAGE_SIZE):
        return jsonify({'error': f'Image too large. Maximum size is {MAX_IMAGE_SIZE // (1024*1024)}MB'}), 400
    
    # Validate magic bytes
    if not validate_image_magic(file):
        return jsonify({'error': 'Invalid image file'}), 400
    
    # Sanitize filename
    safe_filename = sanitize_filename(file.filename)
    if not safe_filename:
        return jsonify({'error': 'Invalid filename'}), 400
    
    try:
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], safe_filename)
        file.save(filepath)
        
        image = cv2.imread(filepath)
        if image is None:
            os.remove(filepath)
            return jsonify({'error': 'Could not load image'}), 400
        
        try:
            results = model(image)[0]
            detections = sv.Detections.from_ultralytics(results)
        except Exception as e:
            logging.error(f"Model prediction failed: {e}")
            os.remove(filepath)
            return jsonify({'error': 'Model prediction failed'}), 500
        
        annotated_image = box_annotator.annotate(scene=image.copy(), detections=detections)
        annotated_image = label_annotator.annotate(scene=annotated_image, detections=detections)
        
        output_filename = f"annotated_{safe_filename}"
        output_path = os.path.join(STATIC_FOLDER, output_filename)
        cv2.imwrite(output_path, annotated_image)
        
        class_counts = {name: 0 for name in class_names}
        if detections.class_id is not None:
            for class_id in detections.class_id:
                class_name = model.names[int(class_id)]
                if class_name in class_counts:
                    class_counts[class_name] += 1
        
        total = sum(class_counts.values())
        percentages = {name: (count / total * 100) if total > 0 else 0 for name, count in class_counts.items()}
        
        # Clean up uploaded file
        try:
            os.remove(filepath)
        except:
            pass
        
        logging.info(f"Image processed for user {g.user_id}: {output_filename}")
        return jsonify({
            'image_url': f'/{output_path}',
            'percentages': percentages
        })
    except Exception as e:
        logging.error(f"Error processing image: {e}")
        return jsonify({'error': 'Error processing image'}), 500

@app.route('/upload_video', methods=['POST', 'OPTIONS'])
@limiter.limit("5 per minute")
@optional_auth
def upload_video():
    global video_path, video_processing_complete
    
    if request.method == 'OPTIONS':
        return jsonify({'status': 'ok'}), 200
    
    if 'video' not in request.files:
        return jsonify({'error': 'No video uploaded'}), 400
    
    file = request.files['video']
    if file.filename == '':
        return jsonify({'error': 'No video selected'}), 400
    
    if not model:
        return jsonify({'error': 'Model not loaded'}), 503
    
    # Validate file extension
    if not validate_file_extension(file.filename, ALLOWED_VIDEO_EXTENSIONS):
        return jsonify({'error': 'Unsupported video format. Use MP4, AVI, WebM, or MOV'}), 400
    
    # Validate file size
    if not validate_file_size(file, MAX_VIDEO_SIZE):
        return jsonify({'error': f'Video too large. Maximum size is {MAX_VIDEO_SIZE // (1024*1024)}MB'}), 400
    
    # Validate magic bytes
    if not validate_video_magic(file):
        return jsonify({'error': 'Invalid video file'}), 400
    
    # Sanitize filename
    safe_filename = sanitize_filename(file.filename)
    if not safe_filename:
        return jsonify({'error': 'Invalid filename'}), 400
    
    try:
        filename = os.path.join(app.config['UPLOAD_FOLDER'], safe_filename)
        file.save(filename)
        video_path = filename
        with counts_lock:
            global cumulative_counts
            cumulative_counts = {name: 0 for name in class_names}
        video_processing_complete = False
        logging.info(f"Video uploaded by user {g.user_id}: {safe_filename}")
        return jsonify({'success': 'Video uploaded, streaming started'})
    except Exception as e:
        logging.error(f"Error uploading video: {e}")
        return jsonify({'error': 'Error uploading video'}), 500

@app.route('/video_feed')
@optional_auth
def video_feed():
    return Response(generate_frames(), mimetype='multipart/x-mixed-replace; boundary=frame')

@app.route('/camera_feed', methods=['POST', 'OPTIONS'])
@limiter.limit("60 per minute")
@require_auth
def camera_feed():
    global frame, camera_counts_data
    
    if request.method == 'OPTIONS':
        return jsonify({'status': 'ok'}), 200
    
    try:
        data = request.json
        if not data or 'image' not in data:
            return jsonify({'error': 'No image data provided'}), 400
        
        # Validate base64 data
        image_data = data['image']
        if not image_data or len(image_data) > MAX_IMAGE_SIZE * 1.4:  # Base64 overhead
            return jsonify({'error': 'Image data too large'}), 400
        
        try:
            if ',' in image_data:
                img_data = base64.b64decode(image_data.split(',')[1])
            else:
                img_data = base64.b64decode(image_data)
        except Exception:
            return jsonify({'error': 'Invalid base64 data'}), 400
        
        np_arr = np.frombuffer(img_data, np.uint8)
        current_frame = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        
        if current_frame is None:
            return jsonify({'error': 'Failed to decode camera frame'}), 400
        
        try:
            results = model(current_frame, verbose=False)[0]
            detections = sv.Detections.from_ultralytics(results)
        except Exception as e:
            logging.error(f"Model prediction failed: {e}")
            return jsonify({'error': 'Model prediction failed'}), 500
        
        frame_counts = {name: 0 for name in class_names}
        if detections.class_id is not None:
            for class_id in detections.class_id:
                class_name = model.names[int(class_id)]
                if class_name in frame_counts:
                    frame_counts[class_name] += 1
                    with camera_lock:
                        camera_counts_data[class_name] += 1
        
        annotated_frame = box_annotator.annotate(scene=current_frame, detections=detections)
        annotated_frame = label_annotator.annotate(scene=annotated_frame, detections=detections)
        
        with lock:
            frame = annotated_frame.copy()
        
        ret, buffer = cv2.imencode('.jpg', annotated_frame, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
        if not ret:
            return jsonify({'error': 'Failed to encode camera frame'}), 500
        
        frame_bytes = buffer.tobytes()
        return Response(frame_bytes, mimetype='image/jpeg')
    except Exception as e:
        logging.error(f"Error processing camera frame: {e}")
        return jsonify({'error': 'Error processing camera frame'}), 500

@app.route('/camera_counts')
@optional_auth
def get_camera_counts():
    with camera_lock:
        total = sum(camera_counts_data.values())
        percentages = {name: (count / total * 100) if total > 0 else 0 for name, count in camera_counts_data.items()}
        return jsonify(percentages.copy())

@app.route('/detection_counts')
@optional_auth
def detection_counts():
    with counts_lock:
        total = sum(cumulative_counts.values())
        percentages = {name: (count / total * 100) if total > 0 else 0 for name, count in cumulative_counts.items()}
        return jsonify(percentages.copy())

@app.route('/final_counts')
@optional_auth
def final_counts():
    global video_processing_complete
    with counts_lock:
        return jsonify({
            'complete': video_processing_complete,
            'percentages': final_percentages.copy()
        })

@app.route('/stop_stream', methods=['POST', 'OPTIONS'])
@optional_auth
def stop_stream():
    global video_path, cumulative_counts, camera_counts_data, video_processing_complete
    
    if request.method == 'OPTIONS':
        return jsonify({'status': 'ok'}), 200
    
    try:
        if video_path and os.path.exists(video_path):
            os.remove(video_path)
        video_path = None
        with counts_lock:
            cumulative_counts = {name: 0 for name in class_names}
        with camera_lock:
            camera_counts_data = {name: 0 for name in class_names}
        video_processing_complete = False
        logging.info(f"Stream stopped by user {g.user_id}")
        return jsonify({'success': 'Stream stopped'})
    except Exception as e:
        logging.error(f"Error stopping stream: {e}")
        return jsonify({'error': 'Error stopping stream'}), 500

@app.route('/stop_camera', methods=['POST', 'OPTIONS'])
@require_auth
def stop_camera():
    global camera_counts_data
    
    if request.method == 'OPTIONS':
        return jsonify({'status': 'ok'}), 200
    
    try:
        with camera_lock:
            camera_counts_data = {name: 0 for name in class_names}
        logging.info(f"Camera stopped by user {g.user_id}")
        return jsonify({'success': 'Camera stopped'})
    except Exception as e:
        logging.error(f"Error stopping camera: {e}")
        return jsonify({'error': 'Error stopping camera'}), 500

# Error handlers
@app.errorhandler(413)
def request_entity_too_large(error):
    return jsonify({'error': f'File too large. Maximum size is {MAX_VIDEO_SIZE // (1024*1024)}MB'}), 413

@app.errorhandler(429)
def ratelimit_handler(e):
    return jsonify({'error': 'Rate limit exceeded. Please try again later.'}), 429

if __name__ == '__main__':
    threading.Thread(target=process_video, daemon=True).start()
    # Use environment variable for debug mode (should be False in production)
    debug_mode = os.environ.get('FLASK_DEBUG', 'false').lower() == 'true'
    app.run(host='0.0.0.0', port=5000, debug=debug_mode)
