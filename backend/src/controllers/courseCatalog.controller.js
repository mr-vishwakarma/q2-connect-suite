const courseCatalogService = require('../services/courseCatalog.service');

const getCourseCatalog = async (req, res) => {
  try {
    const orgId = req.tenant?.organizationId || req.organizationId || null;
    const { search, category, includeInactive } = req.query;
    const isSuperAdmin = req.user?.isSuperAdmin || req.user?.role === 'super_admin' || req.tenant?.isSuperAdmin;

    const result = await courseCatalogService.listCourses({
      organizationId: orgId,
      search,
      category,
      includeInactive: Boolean(isSuperAdmin && includeInactive === 'true'),
    });

    return res.status(200).json({
      success: true,
      data: result.courses || [],
      categories: result.categories || [],
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const upsertSystemCourse = async (req, res) => {
  try {
    const isCreate = !req.params.courseId;
    const course = await courseCatalogService.upsertSystemCourse({
      ...req.body,
      courseId: req.params.courseId || req.body.courseId,
    });
    return res.status(isCreate ? 201 : 200).json({ success: true, data: course });
  } catch (error) {
    const statusCode = error.name === 'ValidationError' ? 400 : (error.statusCode || 500);
    return res.status(statusCode).json({ success: false, message: error.message });
  }
};

module.exports = {
  getCourseCatalog,
  upsertSystemCourse,
};
