import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Save,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'react-toastify';
import { getErrorMessage } from '@/utils/errorHandling';
import {
  CustomFileAttachment,
  ProfileCompletionStatus,
  RegistrationField,
  StudentProfileCompletionResponse,
  registrationFormService,
} from '@/services/api/registrationForm.service';
import { DynamicRegistrationRenderer } from '@/components/registration/DynamicRegistrationRenderer';
import {
  DynamicCustomFormValues,
  buildInitialCustomValues,
  extractCustomFileAttachments,
  validateCustomFieldsSubmission,
} from '@/components/registration/registrationValidationHelpers';

function getStatusBadge(status: ProfileCompletionStatus) {
  switch (status) {
    case 'SUBMITTED':
      return (
        <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 text-[11px]">
          Profile Completed
        </Badge>
      );
    case 'IN_PROGRESS':
      return (
        <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 text-[11px]">
          In Progress
        </Badge>
      );
    case 'NEEDS_UPDATE':
      return (
        <Badge className="bg-rose-500/15 text-rose-300 border-rose-500/30 text-[11px]">
          Update Required
        </Badge>
      );
    case 'NOT_REQUIRED':
      return (
        <Badge variant="outline" className="text-[11px]">
          Not Required
        </Badge>
      );
    default:
      return (
        <Badge className="bg-primary/15 text-primary border-primary/30 text-[11px]">
          Pending Completion
        </Badge>
      );
  }
}

function hydrateProfileValues(
  fields: RegistrationField[],
  existingValues: Record<string, unknown>,
  existingFiles: CustomFileAttachment[]
): DynamicCustomFormValues {
  const initial = buildInitialCustomValues(fields, existingValues);
  for (const field of fields) {
    if (field.type !== 'file_single' && field.type !== 'file_multiple') continue;
    const current = initial[field.fieldId];
    if (current && (!Array.isArray(current) || current.length > 0)) continue;
    const matching = (existingFiles || []).filter((f) => f.fieldId === field.fieldId);
    if (matching.length > 0) {
      initial[field.fieldId] = field.type === 'file_multiple' ? matching : matching[0];
    }
  }
  return initial;
}

export default function ProfileCompletion() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [loading, setLoading] = useState(true);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<StudentProfileCompletionResponse | null>(null);
  const [values, setValues] = useState<DynamicCustomFormValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submittedDone, setSubmittedDone] = useState(false);

  const isMandatoryRedirect = searchParams.get('reason') === 'mandatory';

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await registrationFormService.getStudentProfileCompletion();
      setData(res);
      setValues(
        hydrateProfileValues(
          res.fields || [],
          res.student?.profileCustomFields || {},
          res.student?.customFieldFiles || []
        )
      );
      setSubmittedDone(res.student?.profileCompletionStatus === 'SUBMITTED');
    } catch (err: unknown) {
      setErrorMsg(getErrorMessage(err, 'Unable to load student profile completion form.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const liveProgress = useMemo(() => {
    if (!data?.applicable) return { percentage: 100, remaining: 0, totalRequired: 0 };
    const reqFields = (data.fields || []).filter((f) => f.required && !f.archived && f.enabled !== false);
    if (reqFields.length === 0) {
      return { percentage: data.metrics?.percentage ?? 100, remaining: 0, totalRequired: 0 };
    }
    const check = validateCustomFieldsSubmission(data.sections || [], reqFields, values, {
      stageFilter: 'PROFILE_COMPLETION',
    });
    const remaining = Object.keys(check.errors).length;
    const completed = Math.max(0, reqFields.length - remaining);
    const percentage = Math.round((completed / reqFields.length) * 100);
    return { percentage, remaining, totalRequired: reqFields.length };
  }, [data, values]);

  const handleFieldChange = (fieldId: string, nextVal: unknown) => {
    setValues((prev) => ({ ...prev, [fieldId]: nextVal }));
    setSubmittedDone(false);
    if (errors[fieldId]) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[fieldId];
        return copy;
      });
    }
  };

  const handleSaveDraft = async () => {
    if (!data) return;
    try {
      setSavingDraft(true);
      const files = extractCustomFileAttachments(data.fields || [], values);
      const saved = await registrationFormService.saveStudentProfileCompletionDraft({
        profileCustomFields: values,
        customFieldFiles: files,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              student: {
                ...prev.student,
                profileCompletionStatus: saved.profileCompletionStatus,
                profileCompletionPercentage: saved.profileCompletionPercentage,
                profileCustomFields: saved.profileCustomFields,
                customFieldFiles: saved.customFieldFiles,
              },
              metrics: saved.metrics,
            }
          : prev
      );
      await queryClient.invalidateQueries({ queryKey: ['student-dashboard'] });
      toast.success('Profile progress saved. You can continue anytime.');
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to save draft progress.'));
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;

    const validation = validateCustomFieldsSubmission(
      data.sections || [],
      data.fields || [],
      values,
      { stageFilter: 'PROFILE_COMPLETION' }
    );
    setErrors(validation.errors);
    if (!validation.valid) {
      toast.error(validation.firstError || 'Please complete all highlighted required fields.');
      return;
    }

    try {
      setSubmitting(true);
      const files = extractCustomFileAttachments(data.fields || [], values);
      const res = await registrationFormService.submitStudentProfileCompletion({
        profileCustomFields: values,
        customFieldFiles: files,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              student: {
                ...prev.student,
                profileCompletionStatus: res.profileCompletionStatus,
                profileCompletionPercentage: res.profileCompletionPercentage,
                profileCompletionSubmittedAt: res.profileCompletionSubmittedAt || null,
                profileCustomFields: res.profileCustomFields,
                customFieldFiles: res.customFieldFiles,
              },
            }
          : prev
      );
      setSubmittedDone(true);
      await queryClient.invalidateQueries({ queryKey: ['student-dashboard'] });
      toast.success('Profile completed and submitted successfully!');
    } catch (err: unknown) {
      const apiDetails = (err as { response?: { data?: { details?: Record<string, string> } } })
        ?.response?.data?.details;
      if (apiDetails && typeof apiDetails === 'object') {
        setErrors(apiDetails);
      }
      toast.error(getErrorMessage(err, 'Please verify your profile entries and try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout title="Complete Your Profile" isAdmin={false}>
      <div className="max-w-4xl mx-auto space-y-5 pb-10 animate-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
            <Link to="/student/dashboard">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Dashboard
            </Link>
          </Button>
          {data?.student?.profileCompletionStatus &&
            getStatusBadge(data.student.profileCompletionStatus)}
        </div>

        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        ) : errorMsg ? (
          <Card className="border-destructive/40 bg-card rounded-2xl">
            <CardContent className="p-6 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
              <p className="text-sm font-semibold">{errorMsg}</p>
              <Button size="sm" variant="outline" onClick={loadData}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : !data?.applicable ? (
          <Card className="bg-card border-border rounded-2xl shadow-card">
            <CardContent className="p-8 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <div className="space-y-1">
                <h2 className="text-lg font-bold">Profile Already Complete</h2>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Your hostel has not assigned any additional profile completion questions for your account.
                </p>
              </div>
              <Button asChild size="sm">
                <Link to="/student/dashboard">Go to Dashboard</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {(isMandatoryRedirect || data.student.profileCompletionRequired) &&
              data.student.profileCompletionStatus !== 'SUBMITTED' && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-start gap-3 text-xs text-amber-200">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Action Required by Your Hostel</p>
                    <p className="text-[11px] text-amber-200/85 mt-0.5">
                      Please submit your required hostel profile details below to unlock complaints, suggestions, laundry booking, and mess off requests.
                    </p>
                  </div>
                </div>
              )}

            {/* Progress Card */}
            <Card className="bg-card border-border rounded-2xl shadow-card">
              <CardHeader className="p-4 sm:p-5 pb-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                      <ClipboardCheck className="w-5 h-5 text-primary" />
                      Complete Your Student Profile
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Provide the remaining academic, guardian, and resident details requested by your hostel. Registration details collected earlier are already saved.
                    </CardDescription>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-lg font-bold text-primary">{liveProgress.percentage}%</span>
                    <p className="text-[11px] text-muted-foreground">
                      {liveProgress.remaining === 0
                        ? 'All required fields ready'
                        : `${liveProgress.remaining} required ${liveProgress.remaining === 1 ? 'field' : 'fields'} left`}
                    </p>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="px-4 sm:px-5 pb-4 pt-0 space-y-2">
                <Progress value={liveProgress.percentage} className="h-2" />
                {submittedDone && (
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-400">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4" /> Your profile has been submitted. You can update details here if needed.
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigate('/student/dashboard')}
                      className="h-7 text-xs"
                    >
                      Return to Dashboard
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Stage 2 Dynamic Profile Form */}
            <form onSubmit={handleSubmitProfile} className="space-y-5">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  Hostel Profile Questions (Form v{data.form.version})
                </span>
              </div>

              <DynamicRegistrationRenderer
                sections={data.sections}
                fields={data.fields}
                values={values}
                onChange={handleFieldChange}
                errors={errors}
                mode="registration"
                stageFilter="PROFILE_COMPLETION"
              />

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
                {data.form.settings?.allowSaveAndContinueLater !== false ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={savingDraft || submitting}
                    onClick={handleSaveDraft}
                    className="h-10 text-xs sm:text-sm gap-2"
                  >
                    {savingDraft ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    Save Progress
                  </Button>
                ) : (
                  <div />
                )}

                <Button
                  type="submit"
                  disabled={submitting || savingDraft}
                  className="h-10 px-6 text-xs sm:text-sm font-semibold gap-2 shadow-glow"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  Submit Profile
                </Button>
              </div>
            </form>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
