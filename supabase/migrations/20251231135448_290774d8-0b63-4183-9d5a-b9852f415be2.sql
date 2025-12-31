-- Add INSERT policy for profiles table to allow trigger to create profiles during signup
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);