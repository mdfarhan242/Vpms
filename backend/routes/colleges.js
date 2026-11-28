import { Router } from 'express';
import { adminSupabase } from '../lib/supabase.js';
import { asyncHandler } from '../lib/http-error.js';

const router = Router();

router.get('/', asyncHandler(async (_req, res) => {
  const { data, error } = await adminSupabase
    .from('colleges')
    .select('id, name, college_code')
    .order('name', { ascending: true });

  if (error) throw error;

  res.json({
    colleges: data.map((college) => ({
      id: college.id,
      name: college.name,
      collegeCode: college.college_code
    }))
  });
}));

export default router;
