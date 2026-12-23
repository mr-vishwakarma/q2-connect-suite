const CourseCatalog = require('../models/CourseCatalog');

const DEFAULT_SYSTEM_COURSES = [
  // Engineering
  { courseId: 'eng_btech', courseName: 'B.Tech.', category: 'Engineering', abbreviation: 'B.Tech.', qualificationLevel: 'Undergraduate', sortOrder: 10 },
  { courseId: 'eng_be', courseName: 'B.E.', category: 'Engineering', abbreviation: 'B.E.', qualificationLevel: 'Undergraduate', sortOrder: 11 },
  { courseId: 'eng_mtech', courseName: 'M.Tech.', category: 'Engineering', abbreviation: 'M.Tech.', qualificationLevel: 'Postgraduate', sortOrder: 12 },
  { courseId: 'eng_me', courseName: 'M.E.', category: 'Engineering', abbreviation: 'M.E.', qualificationLevel: 'Postgraduate', sortOrder: 13 },
  { courseId: 'eng_diploma', courseName: 'Diploma in Engineering', category: 'Engineering', abbreviation: 'Diploma Engg', qualificationLevel: 'Diploma', sortOrder: 14 },

  // Computer Applications
  { courseId: 'comp_bca', courseName: 'BCA', category: 'Computer Applications', abbreviation: 'BCA', qualificationLevel: 'Undergraduate', sortOrder: 20 },
  { courseId: 'comp_mca', courseName: 'MCA', category: 'Computer Applications', abbreviation: 'MCA', qualificationLevel: 'Postgraduate', sortOrder: 21 },
  { courseId: 'comp_pgdca', courseName: 'PGDCA', category: 'Computer Applications', abbreviation: 'PGDCA', qualificationLevel: 'Diploma', sortOrder: 22 },

  // Management
  { courseId: 'mgmt_bba', courseName: 'BBA', category: 'Management', abbreviation: 'BBA', qualificationLevel: 'Undergraduate', sortOrder: 30 },
  { courseId: 'mgmt_mba', courseName: 'MBA', category: 'Management', abbreviation: 'MBA', qualificationLevel: 'Postgraduate', sortOrder: 31 },
  { courseId: 'mgmt_pgdm', courseName: 'PGDM', category: 'Management', abbreviation: 'PGDM', qualificationLevel: 'Postgraduate', sortOrder: 32 },

  // Commerce
  { courseId: 'comm_bcom', courseName: 'B.Com.', category: 'Commerce', abbreviation: 'B.Com.', qualificationLevel: 'Undergraduate', sortOrder: 40 },
  { courseId: 'comm_mcom', courseName: 'M.Com.', category: 'Commerce', abbreviation: 'M.Com.', qualificationLevel: 'Postgraduate', sortOrder: 41 },

  // Science
  { courseId: 'sci_bsc', courseName: 'B.Sc.', category: 'Science', abbreviation: 'B.Sc.', qualificationLevel: 'Undergraduate', sortOrder: 50 },
  { courseId: 'sci_msc', courseName: 'M.Sc.', category: 'Science', abbreviation: 'M.Sc.', qualificationLevel: 'Postgraduate', sortOrder: 51 },

  // Arts and Humanities
  { courseId: 'arts_ba', courseName: 'BA', category: 'Arts and Humanities', abbreviation: 'BA', qualificationLevel: 'Undergraduate', sortOrder: 60 },
  { courseId: 'arts_ma', courseName: 'MA', category: 'Arts and Humanities', abbreviation: 'MA', qualificationLevel: 'Postgraduate', sortOrder: 61 },

  // Medical and Healthcare
  { courseId: 'med_mbbs', courseName: 'MBBS', category: 'Medical and Healthcare', abbreviation: 'MBBS', qualificationLevel: 'Undergraduate', sortOrder: 70 },
  { courseId: 'med_bds', courseName: 'BDS', category: 'Medical and Healthcare', abbreviation: 'BDS', qualificationLevel: 'Undergraduate', sortOrder: 71 },
  { courseId: 'med_bams', courseName: 'BAMS', category: 'Medical and Healthcare', abbreviation: 'BAMS', qualificationLevel: 'Undergraduate', sortOrder: 72 },
  { courseId: 'med_bhms', courseName: 'BHMS', category: 'Medical and Healthcare', abbreviation: 'BHMS', qualificationLevel: 'Undergraduate', sortOrder: 73 },
  { courseId: 'med_bpharm', courseName: 'B.Pharm.', category: 'Medical and Healthcare', abbreviation: 'B.Pharm.', qualificationLevel: 'Undergraduate', sortOrder: 74 },
  { courseId: 'med_dpharm', courseName: 'D.Pharm.', category: 'Medical and Healthcare', abbreviation: 'D.Pharm.', qualificationLevel: 'Diploma', sortOrder: 75 },
  { courseId: 'med_bsc_nursing', courseName: 'B.Sc. Nursing', category: 'Medical and Healthcare', abbreviation: 'B.Sc. Nursing', qualificationLevel: 'Undergraduate', sortOrder: 76 },
  { courseId: 'med_gnm', courseName: 'GNM', category: 'Medical and Healthcare', abbreviation: 'GNM', qualificationLevel: 'Diploma', sortOrder: 77 },

  // Law
  { courseId: 'law_llb', courseName: 'LLB', category: 'Law', abbreviation: 'LLB', qualificationLevel: 'Undergraduate', sortOrder: 80 },
  { courseId: 'law_llm', courseName: 'LLM', category: 'Law', abbreviation: 'LLM', qualificationLevel: 'Postgraduate', sortOrder: 81 },

  // Education
  { courseId: 'edu_bed', courseName: 'B.Ed.', category: 'Education', abbreviation: 'B.Ed.', qualificationLevel: 'Undergraduate', sortOrder: 90 },
  { courseId: 'edu_med', courseName: 'M.Ed.', category: 'Education', abbreviation: 'M.Ed.', qualificationLevel: 'Postgraduate', sortOrder: 91 },

  // Other (Always last)
  { courseId: 'other_not_listed', courseName: 'Other / Not Listed', category: 'Other', abbreviation: 'Other', qualificationLevel: 'Other', sortOrder: 9999 },
];

let seedPromise = null;
let hasSeededThisProcess = false;

async function ensureDefaultCoursesSeeded() {
  if (hasSeededThisProcess) {
    const count = await CourseCatalog.countDocuments({ isSystemDefault: true, organizationId: null });
    if (count >= DEFAULT_SYSTEM_COURSES.length) return;
  }
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const ops = DEFAULT_SYSTEM_COURSES.map((course) => ({
        updateOne: {
          filter: { courseId: course.courseId, organizationId: null },
          update: {
            $setOnInsert: {
              ...course,
              isSystemDefault: true,
              isActive: true,
              organizationId: null,
            },
          },
          upsert: true,
        },
      }));
      await CourseCatalog.bulkWrite(ops, { ordered: false });
      hasSeededThisProcess = true;
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}

async function listCourses({ organizationId = null, search = '', category = '', includeInactive = false } = {}) {
  await ensureDefaultCoursesSeeded();

  const filter = {
    $or: organizationId
      ? [{ isSystemDefault: true, organizationId: null }, { isSystemDefault: false, organizationId }]
      : [{ isSystemDefault: true, organizationId: null }],
  };

  if (!includeInactive) {
    filter.isActive = true;
  }
  if (category && category !== 'All') {
    filter.category = String(category).trim();
  }
  if (search && String(search).trim()) {
    const trimmedSearch = String(search).trim().slice(0, 100);
    filter.$text = { $search: trimmedSearch };
  }

  const query = CourseCatalog.find(filter);
  if (filter.$text) {
    query.sort({ score: { $meta: 'textScore' }, sortOrder: 1, category: 1, courseName: 1 });
  } else {
    query.sort({ sortOrder: 1, category: 1, courseName: 1 });
  }
  const courses = await query.lean();

  const categoriesMap = new Map();
  for (const c of courses) {
    if (!categoriesMap.has(c.category)) categoriesMap.set(c.category, []);
    categoriesMap.get(c.category).push(c);
  }

  return {
    courses,
    categories: Array.from(categoriesMap.entries()).map(([catName, items]) => ({
      category: catName,
      courses: items,
    })),
  };
}

async function findCourseById(courseId, organizationId = null) {
  await ensureDefaultCoursesSeeded();
  if (!courseId) return null;
  const cleanId = String(courseId).trim();
  return CourseCatalog.findOne({
    courseId: cleanId,
    isActive: true,
    $or: organizationId
      ? [{ isSystemDefault: true, organizationId: null }, { isSystemDefault: false, organizationId }]
      : [{ isSystemDefault: true, organizationId: null }],
  }).lean();
}

async function findCoursesByIds(courseIds = [], organizationId = null) {
  await ensureDefaultCoursesSeeded();
  const uniqueIds = [...new Set((courseIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();
  const docs = await CourseCatalog.find({
    courseId: { $in: uniqueIds },
    isActive: true,
    $or: organizationId
      ? [{ isSystemDefault: true, organizationId: null }, { isSystemDefault: false, organizationId }]
      : [{ isSystemDefault: true, organizationId: null }],
  }).lean();
  return new Map(docs.map((d) => [d.courseId, d]));
}

async function upsertSystemCourse(payload) {
  await ensureDefaultCoursesSeeded();
  const cleanId = String(payload.courseId || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]+/g, '_');
  if (!cleanId) {
    const err = new Error('courseId is required');
    err.statusCode = 400;
    throw err;
  }
  const cleanName = String(payload.courseName || '').trim();
  const cleanCategory = String(payload.category || '').trim();
  if (!cleanName || !cleanCategory) {
    const err = new Error('courseName and category are required');
    err.statusCode = 400;
    throw err;
  }

  return CourseCatalog.findOneAndUpdate(
    { courseId: cleanId, organizationId: null },
    {
      $set: {
        courseName: cleanName,
        category: cleanCategory,
        abbreviation: String(payload.abbreviation || cleanName).trim(),
        qualificationLevel: payload.qualificationLevel || 'Undergraduate',
        isActive: payload.isActive !== false,
        sortOrder: Number.isFinite(Number(payload.sortOrder)) ? Number(payload.sortOrder) : 200,
        isSystemDefault: true,
      },
    },
    { upsert: true, new: true, runValidators: true }
  ).lean();
}

module.exports = {
  DEFAULT_SYSTEM_COURSES,
  ensureDefaultCoursesSeeded,
  listCourses,
  findCourseById,
  findCoursesByIds,
  upsertSystemCourse,
};
