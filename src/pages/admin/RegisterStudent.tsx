import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useHostel } from '@/contexts/HostelContext';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'react-toastify';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UserPlus,
  Calendar as CalendarIcon,
  Eye,
  EyeOff,
  Home,
  AlertCircle,
  Sparkles,
  User,
  Mail,
  Lock,
  Phone,
  Users,
  Bed,
  IndianRupee,
  Info,
  Send,
  Check,
  Edit3,
  Download,
  Printer,
  ChevronRight,
  GraduationCap,
  Wand2,
  CheckCircle2,
  Copy,
  Building2,
  ShieldCheck,
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { StudentIDCard } from '@/components/admin/StudentIDCard';
import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { ReceiptsSuccessModal } from './components/ReceiptsSuccessModal';
import { FeeReceiptData, SecurityDepositReceiptData } from '@/lib/receiptPdf';
import type { Room as ApiRoom } from '@/types';
import { getErrorMessage } from '@/utils/errorHandling';
import {
  EffectiveFormResponse,
  registrationFormService,
} from '@/services/api/registrationForm.service';
import {
  DynamicRegistrationRenderer,
} from '@/components/registration/DynamicRegistrationRenderer';
import {
  buildInitialCustomValues,
  extractCustomFileAttachments,
  getEffectiveFieldStage,
  validateCustomFieldsSubmission,
} from '@/components/registration/registrationValidationHelpers';

interface PendingApplicant {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  hostel?: string;
}

type Html2CanvasFn = (
  element: HTMLElement,
  options?: { scale?: number; useCORS?: boolean; backgroundColor?: string | null }
) => Promise<HTMLCanvasElement>;

interface Room {
  id: string;
  room_number: string;
  capacity: number;
  occupied_count: number;
  status: 'available' | 'full';
}

function RegisterStudentContent() {
  const { user, isAdmin, isWarden, loading } = useAuth();
  const hasStaffAccess = isAdmin || isWarden;
  const { selectedHostel, selectedHostelId, currentBranch } = useHostel();
  const navigate = useNavigate();

  // Active view: 'form' (Image 1) or 'preview' (Image 2)
  const [viewMode, setViewMode] = useState<'form' | 'preview'>('form');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>('');
  const [roomError, setRoomError] = useState<string>('');
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    parent_phone: '',
    guardianName: '',
    guardianRelation: 'Parent',
    guardianPhone: '',
    guardianAltPhone: '',
    guardianEmail: '',
    isEmergencyContact: true,
    fees: '',
    securityDeposit: '',
    password: '',
    username: '',
  });
  const [startDate, setStartDate] = useState<Date | undefined>(new Date());
  const [showPassword, setShowPassword] = useState(false);
  const [showPreviewPassword, setShowPreviewPassword] = useState(false);
  const [initialFeePaid, setInitialFeePaid] = useState(false);
  const [lastCreated, setLastCreated] = useState<{
    name: string;
    username: string;
    email: string;
    pass: string;
    studentCode?: string;
  } | null>(null);

  const [createdReceipts, setCreatedReceipts] = useState<{
    feeReceipt?: FeeReceiptData | null;
    depositReceipt?: SecurityDepositReceiptData | null;
  } | null>(null);
  const [showReceiptsModal, setShowReceiptsModal] = useState(false);

  const [searchParams] = useSearchParams();
  const applicantIdParam = searchParams.get('applicantId');
  const [pendingApplicants, setPendingApplicants] = useState<PendingApplicant[]>([]);
  const [selectedApplicantId, setSelectedApplicantId] = useState<string>(applicantIdParam || '');
  const [effectiveForm, setEffectiveForm] = useState<EffectiveFormResponse | null>(null);
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});

  const idCardRef = useRef<HTMLDivElement>(null);

  const applyApplicantData = useCallback((applicant: PendingApplicant) => {
    if (!applicant) return;
    const userEmail = (applicant.email || '').toLowerCase().trim();
    setSelectedApplicantId(applicant.id);
    setFormData(prev => ({
      ...prev,
      name: applicant.name || '',
      email: userEmail,
      username: userEmail.split('@')[0] || userEmail,
      password: `${(applicant.name || 'Student').split(' ')[0]}@1234`,
      phone: applicant.phone || '',
    }));
    toast.info(`Auto-filled details for Google applicant ${applicant.name}`);
  }, []);

  useEffect(() => {
    const fetchPending = async () => {
      try {
        const res = await api.get('/students/pending-registrations');
        if (res.data?.success && res.data.data) {
          setPendingApplicants(res.data.data);
          if (applicantIdParam) {
            const found = (res.data.data as PendingApplicant[]).find((a) => a.id === applicantIdParam);
            if (found) applyApplicantData(found);
          }
        }
      } catch (err) {
        console.error('Failed to load pending applicants', err);
      }
    };
    if (user && hasStaffAccess) fetchPending();
  }, [user, hasStaffAccess, applicantIdParam, applyApplicantData]);

  useEffect(() => {
    let active = true;
    const loadFormSchema = async () => {
      try {
        const res = await registrationFormService.getEffectiveForm(selectedHostelId || undefined);
        if (!active) return;
        setEffectiveForm(res);
        setCustomValues(buildInitialCustomValues(res.form?.fields || []));
        setCustomErrors({});
      } catch (err) {
        console.warn('Unable to load custom registration schema; falling back to defaults:', err);
      }
    };
    if (user && hasStaffAccess) loadFormSchema();
    return () => {
      active = false;
    };
  }, [user, hasStaffAccess, selectedHostelId]);

  // Auto-generate temp password
  const handleAutoGeneratePassword = () => {
    const firstName = formData.name.split(' ')[0] || 'Student';
    const phonePart = formData.phone.replace(/\D/g, '').slice(-4) || '1234';
    const generated = `${firstName}@${phonePart}`;
    setFormData(prev => ({ ...prev, password: generated }));
    toast.info(`Generated password: ${generated}`);
  };

  useEffect(() => {
    if (!loading && (!user || !hasStaffAccess)) {
      navigate('/login?role=admin');
    }
  }, [user, hasStaffAccess, loading, navigate]);

  // Fetch available rooms
  const fetchRooms = useCallback(async () => {
    try {
      const params: { limit: number; hostelId?: string; hostel?: string } = { limit: 100 };
      if (selectedHostelId) params.hostelId = selectedHostelId;
      if (selectedHostel) params.hostel = selectedHostel;
      const response = await api.get('/rooms', { params });
      if (response.data?.success && Array.isArray(response.data.data)) {
        const mapped = response.data.data.map((r: ApiRoom & { room_number?: string; occupied_count?: number }) => ({
          id: r._id || r.id || '',
          room_number: r.roomNumber || r.room_number || '',
          capacity: r.capacity ?? 2,
          occupied_count: r.occupiedCount ?? r.occupied_count ?? 0,
          status: r.status || ((r.occupiedCount ?? 0) >= (r.capacity ?? 2) ? 'full' : 'available'),
        }));
        setRooms(mapped);
      }
    } catch (err) {
      console.error('Error fetching rooms:', err);
      setRooms([]);
    }
  }, [selectedHostel, selectedHostelId]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  // Reset selected room whenever selectedHostel or selectedHostelId changes
  useEffect(() => {
    setSelectedRoomId('');
    setRoomError('');
  }, [selectedHostel, selectedHostelId]);

  // Prefill default security deposit from hostel settings if configured
  useEffect(() => {
    const fetchHostelSettings = async () => {
      try {
        const res = await api.get(`/settings/${selectedHostel}`);
        if (res.data?.success && res.data.data) {
          const defaultDeposit = res.data.data.securityDeposit ?? res.data.data.defaultSecurityDeposit;
          if (defaultDeposit !== undefined && defaultDeposit !== null) {
            setFormData(prev => ({
              ...prev,
              securityDeposit: prev.securityDeposit || String(defaultDeposit)
            }));
          }
        }
      } catch (err) {
        // Non-fatal if settings not yet initialized for this branch
      }
    };
    if (selectedHostel) {
      fetchHostelSettings();
    }
  }, [selectedHostel]);

  // Validate room selection
  const validateRoom = (roomId: string) => {
    if (!roomId) {
      setRoomError('');
      return true;
    }

    const room = rooms.find(r => r.id === roomId);
    if (!room) {
      setRoomError('Room not found');
      return false;
    }

    if (room.occupied_count >= room.capacity) {
      setRoomError(`❌ No Capacity in Room ${room.room_number}`);
      return false;
    }

    setRoomError('');
    return true;
  };

  const handleRoomChange = (roomId: string) => {
    setSelectedRoomId(roomId);
    validateRoom(roomId);
  };

  // Validate form fields prior to preview or submission
  const validateForm = () => {
    if (!formData.name.trim()) {
      toast.error('Full Name is required');
      return false;
    }
    if (!formData.email.trim()) {
      toast.error('Student Email is required');
      return false;
    }
    if (!formData.username.trim()) {
      toast.error('User ID is required');
      return false;
    }
    if (!formData.password) {
      toast.error('Password is required');
      return false;
    }
    if (!formData.phone.trim()) {
      toast.error('Phone Number is required');
      return false;
    }
    const guardianPhone = formData.guardianPhone.trim() || formData.parent_phone.trim();
    if (!guardianPhone) {
      toast.error("Parent / Guardian Mobile Number is required");
      return false;
    }
    if (!selectedRoomId) {
      toast.error('Please select a Room Number');
      return false;
    }
    if (selectedRoomId && !validateRoom(selectedRoomId)) {
      toast.error(roomError || 'Selected room is not available');
      return false;
    }
    if (!formData.fees || parseFloat(formData.fees) <= 0) {
      toast.error('Monthly Fees is required');
      return false;
    }
    if (!startDate) {
      toast.error('Joining Date is required');
      return false;
    }
    if (effectiveForm?.form) {
      const check = validateCustomFieldsSubmission(
        effectiveForm.form.sections || [],
        effectiveForm.form.fields || [],
        customValues,
        { stageFilter: 'REGISTRATION' }
      );
      setCustomErrors(check.errors);
      if (!check.valid) {
        toast.error(check.firstError || 'Please complete all required custom registration fields.');
        return false;
      }
    }
    return true;
  };

  // Transition to Preview View
  const handleGoToPreview = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (!validateForm()) return;
    setViewMode('preview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Submit Student Registration
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLastCreated(null);

    if (!validateForm()) {
      setViewMode('form');
      return;
    }

    const normalizedUsername = formData.username.toLowerCase().split('@')[0].trim();
    const selectedRoom = rooms.find(r => r.id === selectedRoomId);
    const roomNumber = selectedRoom?.room_number || '';
    const email = formData.email.toLowerCase().trim();
    const effectiveGuardianPhone = formData.guardianPhone.trim() || formData.parent_phone.trim();

    setIsSubmitting(true);

    const endpoint = selectedApplicantId
      ? `/students/approve-and-register/${selectedApplicantId}`
      : '/students';

    try {
      const response = await api.post(endpoint, {
        name: formData.name,
        username: normalizedUsername,
        password: formData.password,
        phone: formData.phone,
        parentPhone: effectiveGuardianPhone,
        guardian: {
          name: formData.guardianName.trim() || (formData.name ? `Guardian of ${formData.name}` : 'Parent/Guardian'),
          relationship: formData.guardianRelation || 'Parent',
          phone: effectiveGuardianPhone,
          alternatePhone: formData.guardianAltPhone.trim() || undefined,
          email: formData.guardianEmail.trim() ? formData.guardianEmail.trim().toLowerCase() : undefined,
          isEmergencyContact: formData.isEmergencyContact ?? true,
        },
        roomNo: roomNumber,
        fees: formData.fees ? parseFloat(formData.fees) : 0,
        securityDeposit: formData.securityDeposit ? Math.max(0, parseFloat(formData.securityDeposit)) : 0,
        hostel: selectedHostel,
        hostelId: selectedHostelId,
        startDate: startDate ? format(startDate, 'yyyy-MM-dd') : null,
        email: email,
        initialFeePaid: initialFeePaid,
        registrationFormVersion: effectiveForm?.form?.version || undefined,
        customFields: effectiveForm?.form ? customValues : undefined,
        customFieldFiles: effectiveForm?.form
          ? extractCustomFileAttachments(effectiveForm.form.fields || [], customValues)
          : undefined,
      });

      if (response.data?.success) {
        toast.success(`Student ${formData.name} registered successfully!`);
        
        if (response.data?.data?.receipts) {
          setCreatedReceipts(response.data.data.receipts);
          setShowReceiptsModal(true);
        }

        setLastCreated({
          name: formData.name,
          username: normalizedUsername,
          email: email,
          pass: formData.password,
          studentCode: response.data?.data?.student?.studentCode,
        });

        if (selectedApplicantId) {
          setPendingApplicants(prev => prev.filter(a => a.id !== selectedApplicantId));
          setSelectedApplicantId('');
        }

        setFormData({
          name: '',
          email: '',
          phone: '',
          parent_phone: '',
          guardianName: '',
          guardianRelation: 'Parent',
          guardianPhone: '',
          guardianAltPhone: '',
          guardianEmail: '',
          isEmergencyContact: true,
          fees: '',
          securityDeposit: '',
          password: '',
          username: '',
        });
        setSelectedRoomId('');
        setStartDate(new Date());
        setInitialFeePaid(false);
        setCustomValues(buildInitialCustomValues(effectiveForm?.form?.fields || []));
        setCustomErrors({});
        fetchRooms();
        setViewMode('form');
      }
    } catch (error: unknown) {
      console.error('Error registering student:', error);
      toast.error(getErrorMessage(error, 'Failed to register student'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Download Student ID Card as high-resolution PNG image
  const handleDownloadIDCard = async () => {
    const cardElem = document.getElementById('student-id-card-element');
    if (!cardElem) return;
    try {
      toast.info('Generating high-resolution ID card...');
      const html2canvasModule = await import('html2canvas');
      const html2canvas = (html2canvasModule.default || html2canvasModule) as unknown as Html2CanvasFn;
      const canvas = await html2canvas(cardElem, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: null,
      });
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `${(formData.name || 'Student').replace(/\s+/g, '_')}_ID_Card.png`;
      link.href = dataUrl;
      link.click();
      toast.success('ID Card downloaded successfully!');
    } catch (err) {
      console.error('Download ID card error:', err);
      toast.error('Failed to download image. You can use Print ID Card instead.');
    }
  };

  // Print Student ID Card safely via DOM construction (no document.write HTML interpolation)
  const handlePrintIDCard = () => {
    const cardElem = document.getElementById('student-id-card-element');
    if (!cardElem) return;
    const printWindow = window.open('', '_blank', 'width=600,height=800');
    if (!printWindow) {
      toast.error('Please allow popups to print ID card');
      return;
    }

    const printDoc = printWindow.document;
    printDoc.open();
    let htmlEl = printDoc.documentElement;
    if (!htmlEl) {
      htmlEl = printDoc.createElement('html');
      printDoc.appendChild(htmlEl);
    }
    let headEl = printDoc.head;
    if (!headEl) {
      headEl = printDoc.createElement('head');
      htmlEl.appendChild(headEl);
    } else {
      while (headEl.firstChild) headEl.removeChild(headEl.firstChild);
    }
    let bodyEl = printDoc.body;
    if (!bodyEl) {
      bodyEl = printDoc.createElement('body');
      htmlEl.appendChild(bodyEl);
    } else {
      while (bodyEl.firstChild) bodyEl.removeChild(bodyEl.firstChild);
    }

    const titleEl = printDoc.createElement('title');
    titleEl.textContent = `Student ID Card - ${formData.name || 'Student'}`;
    headEl.appendChild(titleEl);

    document.querySelectorAll('link[rel="stylesheet"], style').forEach((styleNode) => {
      headEl.appendChild(printDoc.importNode(styleNode, true));
    });

    const styleEl = printDoc.createElement('style');
    styleEl.textContent = [
      '@page { size: auto; margin: 15mm; }',
      'body { margin: 0; padding: 20px; display: flex; justify-content: center; align-items: center; background: #fff; font-family: sans-serif; }',
      '@media print {',
      '  body { padding: 0; background: transparent; }',
      '  #student-id-card-element { -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
      '}',
    ].join('\n');
    headEl.appendChild(styleEl);

    bodyEl.appendChild(printDoc.importNode(cardElem, true));
    printDoc.close();

    try {
      printWindow.opener = null;
    } catch {
      // Ignore read-only opener in test doubles
    }

    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 600);
  };

  if (loading) {
    return (
      <div className="py-8"><InlineSkeletonList rows={5} /></div>
    );
  }

  const selectedRoom = rooms.find(r => r.id === selectedRoomId);
  const roomDisplayName = selectedRoom ? selectedRoom.room_number : 'Not assigned';

  return (
    <div className="w-full max-w-6xl mx-auto px-2 sm:px-4 py-3 space-y-6 text-foreground">
      {/* Top Bar with Breadcrumbs & Branch Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/40">
        {/* Breadcrumbs */}
        <nav className="flex items-center gap-2 text-xs font-medium text-zinc-400">
          <Link to="/admin/dashboard" className="hover:text-white transition-colors flex items-center gap-1">
            <Home className="w-3.5 h-3.5" />
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
          <Link to="/admin/students" className="hover:text-white transition-colors">
            Students
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
          {viewMode === 'form' ? (
            <span className="text-zinc-200 font-semibold">Register Student</span>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setViewMode('form')}
                className="hover:text-white transition-colors cursor-pointer"
              >
                Register Student
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
              <span className="text-zinc-200 font-semibold">Preview</span>
            </>
          )}
        </nav>

        {/* Active Verified Branch Badge (Locked to active hostel to prevent cross-branch conflicts) */}
        <div className="flex items-center self-start sm:self-auto">
          <div className="flex items-center gap-2 bg-[#121622] px-3.5 py-1.5 rounded-xl border border-white/10 shadow-inner text-xs font-semibold text-zinc-300">
            <Building2 className="w-3.5 h-3.5 text-red-500 shrink-0" />
            <span className="text-zinc-400">Assigned Branch:</span>
            <span className="text-white font-bold">{currentBranch?.name || selectedHostel || 'Active Branch'}</span>
            <span className="text-[10px] bg-red-600/20 text-red-400 px-2 py-0.5 rounded-md font-mono border border-red-500/30">
              Verified
            </span>
          </div>
        </div>
      </div>

      {/* Google Pending Applicants Quick-Bar */}
      {pendingApplicants.length > 0 && viewMode === 'form' && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-500 font-medium">
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>
              <strong>{pendingApplicants.length}</strong> Google applicant registration{pendingApplicants.length === 1 ? '' : 's'} waiting for approval
            </span>
          </div>
          <div className="w-full sm:w-auto">
            <Select
              value={selectedApplicantId}
              onValueChange={(id) => {
                const applicant = pendingApplicants.find(a => a.id === id);
                if (applicant) applyApplicantData(applicant);
              }}
            >
              <SelectTrigger className="h-8 text-xs bg-black/40 border-amber-500/40 text-white w-full sm:w-[220px]">
                <SelectValue placeholder="Auto-fill applicant" />
              </SelectTrigger>
              <SelectContent className="bg-[#121622] border-border text-white">
                {pendingApplicants.map(a => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} ({a.hostel})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {/* Success Notification Banner if just created */}
      {lastCreated && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="p-4 rounded-2xl border border-emerald-500/40 bg-emerald-950/20 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="font-semibold text-emerald-400 text-sm flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Student {lastCreated.name} Registered Successfully!
            </h4>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                navigator.clipboard.writeText(`Name: ${lastCreated.name}\nUser ID: ${lastCreated.username}\nEmail: ${lastCreated.email}\nPassword: ${lastCreated.pass}`);
                toast.success('Credentials copied to clipboard!');
              }}
              className="h-7 text-xs border-emerald-500/40 bg-emerald-900/30 text-emerald-300 hover:bg-emerald-900/50 flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Credentials
            </Button>
          </div>
          <div className="text-xs text-zinc-400 grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono">
            <div><span className="font-sans font-medium text-zinc-200">User ID:</span> {lastCreated.username}</div>
            <div><span className="font-sans font-medium text-zinc-200">Email:</span> {lastCreated.email}</div>
            <div><span className="font-sans font-medium text-zinc-200">Password:</span> {lastCreated.pass}</div>
          </div>
        </motion.div>
      )}

      {/* MAIN CONTENT: Switch between Form (Image 1) and Preview (Image 2) */}
      <AnimatePresence mode="wait">
        {viewMode === 'form' ? (
          /* =========================================================================
             VIEW 1: FORM (IMAGE 1)
             ========================================================================= */
          <motion.div
            key="form-view"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.25 }}
            className="space-y-6"
          >
            {/* Top Banner Row */}
            <div className="flex items-center justify-between gap-2 sm:gap-4">
              <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-red-600 flex items-center justify-center text-white shadow-lg shadow-red-600/30 shrink-0">
                  <UserPlus className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-2xl font-bold tracking-tight text-white leading-tight truncate">
                    Register New Student
                  </h2>
                  <p className="text-[11px] sm:text-xs text-zinc-400 mt-0.5 truncate">
                    Add a new student to <span className="text-red-500 font-semibold">{currentBranch?.name || selectedHostel}</span> (Branch Code: {currentBranch?.code || selectedHostel})
                  </p>
                </div>
              </div>

              {/* Decorative "Building Better Tomorrows" Badge */}
              <div className="bg-[#121622] border border-white/5 rounded-xl sm:rounded-2xl px-2.5 py-1.5 sm:px-4 sm:py-2.5 flex items-center gap-2 sm:gap-3.5 shadow-xl shrink-0">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-red-950/40 border border-red-500/20 flex items-center justify-center text-red-500 shrink-0">
                  <GraduationCap className="w-4 h-4 sm:w-6 sm:h-6" />
                </div>
                <div>
                  <span className="block text-[9px] sm:text-[11px] font-medium text-zinc-400 leading-tight">
                    Building
                  </span>
                  <span className="block text-[10px] sm:text-xs font-bold text-red-500 whitespace-nowrap leading-tight">
                    Better Tomorrows
                  </span>
                  <div className="w-5 sm:w-7 h-0.5 bg-red-500 rounded-full mt-0.5" />
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
              {/* SECTION 1: Personal Information */}
              <div className="bg-[#121622] border border-white/5 rounded-2xl p-3.5 sm:p-6 shadow-xl space-y-4 sm:space-y-5">
                {/* Section Header */}
                <div className="flex items-center gap-2.5 sm:gap-3 pb-2 border-b border-white/5">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white leading-tight">
                      Personal Information
                    </h3>
                    <p className="text-[11px] sm:text-xs text-zinc-400">
                      Basic details about the student
                    </p>
                  </div>
                </div>

                {/* 2-Column Fields Grid (Matches Mobile Reference Screenshot) */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-5">
                  {/* Full Name */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="name" className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate block">
                      Full Name <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-500 absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="Enter full name"
                        required
                        className="bg-[#181d2a] border-border/40 pl-8 sm:pl-10 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                    </div>
                  </div>

                  {/* Student Email */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="email" className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate block">
                      Student Email <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-500 absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        id="email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="student@example.com"
                        required
                        className="bg-[#181d2a] border-border/40 pl-8 sm:pl-10 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                    </div>
                  </div>

                  {/* User ID */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="username" className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate block">
                      User ID (for login) <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <span className="absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-xs sm:text-sm font-bold pointer-events-none">
                        @
                      </span>
                      <Input
                        id="username"
                        value={formData.username}
                        onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                        placeholder="e.g. karan123"
                        required
                        className="bg-[#181d2a] border-border/40 pl-7 sm:pl-10 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                    </div>
                  </div>

                  {/* Password */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="password" className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate block">
                      Password <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-500 absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Enter or generate"
                        required
                        className="bg-[#181d2a] border-border/40 pl-8 sm:pl-10 pr-8 sm:pr-10 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-2 sm:right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition-colors"
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                      </button>
                    </div>
                    {/* Auto-Generate Button */}
                    <div className="flex justify-end pt-0.5">
                      <button
                        type="button"
                        onClick={handleAutoGeneratePassword}
                        className="text-[10px] sm:text-xs font-semibold text-red-500 hover:text-red-400 flex items-center gap-1 transition-colors"
                      >
                        <Wand2 className="w-3 h-3 text-red-500" />
                        Auto-Generate
                      </button>
                    </div>
                  </div>

                  {/* Phone Number */}
                  <div className="space-y-1 sm:space-y-1.5 sm:col-span-2">
                    <Label htmlFor="phone" className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate block">
                      Student Phone Number <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative flex items-center">
                      <div className="flex items-center gap-1 bg-[#141824] border border-border/40 border-r-0 rounded-l-md px-2 sm:px-3 h-9 sm:h-10 text-zinc-300 text-[11px] sm:text-xs font-semibold shrink-0">
                        <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400" />
                        <span>+91</span>
                      </div>
                      <Input
                        id="phone"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        placeholder="Enter 10-digit mobile number"
                        required
                        className="bg-[#181d2a] border-border/40 rounded-l-none pl-2.5 sm:pl-3 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: Parent / Guardian Information */}
              <div className="bg-[#121622] border border-white/5 rounded-2xl p-3.5 sm:p-6 shadow-xl space-y-4 sm:space-y-5">
                <div className="flex items-center gap-2.5 sm:gap-3 pb-2 border-b border-white/5">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white leading-tight">
                      Parent / Guardian Information
                    </h3>
                    <p className="text-[11px] sm:text-xs text-zinc-400">
                      Official guardian contact details and relationship
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-5">
                  {/* Guardian Full Name */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="guardianName" className="text-[11px] sm:text-xs font-semibold text-zinc-300 flex items-center gap-1 truncate">
                      <User className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 shrink-0" />
                      <span>Guardian Full Name</span>
                    </Label>
                    <Input
                      id="guardianName"
                      value={formData.guardianName}
                      onChange={(e) => setFormData({ ...formData, guardianName: e.target.value })}
                      placeholder="e.g., Rajesh Sharma"
                      className="bg-[#181d2a] border-border/40 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                    />
                  </div>

                  {/* Relationship */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="guardianRelation" className="text-[11px] sm:text-xs font-semibold text-zinc-300 flex items-center gap-1 truncate">
                      <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 shrink-0" />
                      <span>Relationship <span className="text-red-500">*</span></span>
                    </Label>
                    <Select
                      value={formData.guardianRelation}
                      onValueChange={(val) => setFormData({ ...formData, guardianRelation: val })}
                    >
                      <SelectTrigger className="bg-[#181d2a] border-border/40 h-9 sm:h-10 text-xs sm:text-sm text-white">
                        <SelectValue placeholder="Select relationship" />
                      </SelectTrigger>
                      <SelectContent className="bg-[#121622] border-border text-white">
                        <SelectItem value="Father">Father</SelectItem>
                        <SelectItem value="Mother">Mother</SelectItem>
                        <SelectItem value="Parent">Parent</SelectItem>
                        <SelectItem value="Legal Guardian">Legal Guardian</SelectItem>
                        <SelectItem value="Local Guardian">Local Guardian</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Primary Guardian Mobile (+91) */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="guardianPhone" className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate block">
                      Primary Guardian Mobile <span className="text-red-500">*</span>
                    </Label>
                    <div className="relative flex items-center">
                      <div className="flex items-center gap-1 bg-[#141824] border border-border/40 border-r-0 rounded-l-md px-2 sm:px-3 h-9 sm:h-10 text-zinc-300 text-[11px] sm:text-xs font-semibold shrink-0">
                        <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400" />
                        <span>+91</span>
                      </div>
                      <Input
                        id="guardianPhone"
                        value={formData.guardianPhone || formData.parent_phone}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData({ ...formData, guardianPhone: val, parent_phone: val });
                        }}
                        placeholder="Enter 10-digit mobile number"
                        required
                        className="bg-[#181d2a] border-border/40 rounded-l-none pl-2.5 sm:pl-3 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                    </div>
                  </div>

                  {/* Alternate Contact Number */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="guardianAltPhone" className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate block">
                      Alternate Contact <span className="text-zinc-500 font-normal">(Optional)</span>
                    </Label>
                    <div className="relative flex items-center">
                      <div className="flex items-center gap-1 bg-[#141824] border border-border/40 border-r-0 rounded-l-md px-2 sm:px-3 h-9 sm:h-10 text-zinc-300 text-[11px] sm:text-xs font-semibold shrink-0">
                        <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400" />
                        <span>+91</span>
                      </div>
                      <Input
                        id="guardianAltPhone"
                        value={formData.guardianAltPhone}
                        onChange={(e) => setFormData({ ...formData, guardianAltPhone: e.target.value })}
                        placeholder="Optional alternate mobile"
                        className="bg-[#181d2a] border-border/40 rounded-l-none pl-2.5 sm:pl-3 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                    </div>
                  </div>

                  {/* Guardian Email */}
                  <div className="space-y-1 sm:space-y-1.5 sm:col-span-2">
                    <Label htmlFor="guardianEmail" className="text-[11px] sm:text-xs font-semibold text-zinc-300 flex items-center gap-1 truncate">
                      <Mail className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 shrink-0" />
                      <span>Guardian Email <span className="text-zinc-500 font-normal">(Optional)</span></span>
                    </Label>
                    <Input
                      id="guardianEmail"
                      type="email"
                      value={formData.guardianEmail}
                      onChange={(e) => setFormData({ ...formData, guardianEmail: e.target.value })}
                      placeholder="e.g., parent@example.com"
                      className="bg-[#181d2a] border-border/40 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 3: Academic & Hostel Details */}
              <div className="bg-[#121622] border border-white/5 rounded-2xl p-3.5 sm:p-6 shadow-xl space-y-4 sm:space-y-5">
                {/* Section Header */}
                <div className="flex items-center gap-2.5 sm:gap-3 pb-2 border-b border-white/5">
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0">
                    <Home className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-white leading-tight">
                      Academic & Hostel Details
                    </h3>
                    <p className="text-[11px] sm:text-xs text-zinc-400">
                      Assign room and fee details
                    </p>
                  </div>
                </div>

                {/* 2-Column Fields Grid */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-5">
                  {/* Room Number */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="room" className="text-[11px] sm:text-xs font-semibold text-zinc-300 flex items-center gap-1 truncate">
                      <Bed className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 shrink-0" />
                      <span>Room Number <span className="text-red-500">*</span></span>
                    </Label>
                    <Select value={selectedRoomId} onValueChange={handleRoomChange}>
                      <SelectTrigger className="h-9 sm:h-10 text-xs sm:text-sm bg-[#181d2a] border-border/40 text-white focus:border-red-500">
                        <SelectValue placeholder="Select a room">
                          {selectedRoom ? `Room ${selectedRoom.room_number}` : undefined}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent className="bg-[#121622] border-border text-white">
                        {rooms.length === 0 ? (
                          <SelectItem value="none" disabled>No rooms available for {selectedHostel}. Add rooms first.</SelectItem>
                        ) : (
                          rooms.map((room) => (
                            <SelectItem
                              key={room.id}
                              value={room.id}
                              disabled={room.status === 'full'}
                            >
                              Room {room.room_number} ({room.occupied_count}/{room.capacity})
                              {room.status === 'full' ? ' - Full' : ' - Available'}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                    {roomError && (
                      <p className="text-[10px] sm:text-xs text-destructive flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        {roomError}
                      </p>
                    )}
                  </div>

                  {/* Monthly Fees */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="fees" className="text-[11px] sm:text-xs font-semibold text-zinc-300 flex items-center gap-1 truncate">
                      <IndianRupee className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 shrink-0" />
                      <span>Monthly Fees (₹) <span className="text-red-500">*</span></span>
                    </Label>
                    <div className="relative">
                      <span className="absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-xs sm:text-sm font-semibold pointer-events-none">
                        ₹
                      </span>
                      <Input
                        id="fees"
                        type="number"
                        value={formData.fees}
                        onChange={(e) => setFormData({ ...formData, fees: e.target.value })}
                        placeholder="e.g., 5000"
                        required
                        className="bg-[#181d2a] border-border/40 pl-7 sm:pl-9 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                    </div>
                  </div>

                  {/* Security Deposit (₹) */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label htmlFor="securityDeposit" className="text-[11px] sm:text-xs font-semibold text-zinc-300 flex items-center gap-1 truncate">
                      <IndianRupee className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 shrink-0" />
                      <span>Security Deposit (₹)</span>
                    </Label>
                    <div className="relative">
                      <span className="absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 text-zinc-500 text-xs sm:text-sm font-semibold pointer-events-none">
                        ₹
                      </span>
                      <Input
                        id="securityDeposit"
                        type="number"
                        min="0"
                        value={formData.securityDeposit}
                        onChange={(e) => setFormData({ ...formData, securityDeposit: e.target.value })}
                        placeholder="Enter required security deposit amount"
                        className="bg-[#181d2a] border-border/40 pl-7 sm:pl-9 h-9 sm:h-10 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-red-500"
                      />
                    </div>
                  </div>

                  {/* Joining Date */}
                  <div className="space-y-1 sm:space-y-1.5">
                    <Label className="text-[11px] sm:text-xs font-semibold text-zinc-300 flex items-center gap-1 truncate">
                      <CalendarIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 shrink-0" />
                      <span>Joining Date <span className="text-red-500">*</span></span>
                    </Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          className={cn(
                            "w-full justify-start text-left font-normal bg-[#181d2a] border-border/40 text-white hover:bg-[#1f2536] h-9 sm:h-10 text-[11px] sm:text-xs px-2.5 sm:px-3 truncate",
                            !startDate && "text-zinc-500"
                          )}
                        >
                          <CalendarIcon className="mr-1.5 sm:mr-2 h-3.5 w-3.5 text-zinc-400 shrink-0" />
                          <span className="truncate">{startDate ? format(startDate, "MMMM do, yyyy") : "Select joining date"}</span>
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 bg-[#121622] border-border text-white" align="start">
                        <Calendar
                          mode="single"
                          selected={startDate}
                          onSelect={setStartDate}
                          initialFocus
                          className="p-3 pointer-events-auto"
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                </div>

                {/* Optional Initial Fee Paid Switch */}
                {formData.fees && parseFloat(formData.fees) > 0 && (
                  <div className="pt-2 flex items-center justify-between border-t border-white/5">
                    <div className="text-[11px] sm:text-xs">
                      <span className="font-semibold text-zinc-200">First Month Fee Status: </span>
                      <span className={initialFeePaid ? 'text-emerald-400 font-bold' : 'text-zinc-400'}>
                        {initialFeePaid ? 'Mark as Paid & Generate Receipt' : 'Unpaid (Due on check-in)'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInitialFeePaid(!initialFeePaid)}
                      className={cn(
                        'relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out',
                        initialFeePaid ? 'bg-emerald-500' : 'bg-zinc-700'
                      )}
                    >
                      <span
                        className={cn(
                          'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out',
                          initialFeePaid ? 'translate-x-5' : 'translate-x-0'
                        )}
                      />
                    </button>
                  </div>
                )}
              </div>

              {/* Dynamic Organization / Branch Custom Registration Sections (Stage 1 only) */}
              {effectiveForm?.form &&
                effectiveForm.form.fields?.some(
                  (f) => !f.isSystem && !f.archived && f.enabled !== false && getEffectiveFieldStage(f) === 'REGISTRATION'
                ) && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-primary" />
                        Additional Admission Sections ({effectiveForm.source === 'BRANCH_OVERRIDE' ? 'Branch Custom' : 'Hostel Standard'} v{effectiveForm.form.version})
                      </span>
                      {isAdmin && (
                        <Link to="/admin/registration-form" className="text-[11px] text-primary hover:underline">
                          Customize Form
                        </Link>
                      )}
                    </div>
                    <DynamicRegistrationRenderer
                      sections={effectiveForm.form.sections || []}
                      fields={effectiveForm.form.fields || []}
                      values={customValues}
                      onChange={(fieldId, nextVal) => {
                        setCustomValues((prev) => ({ ...prev, [fieldId]: nextVal }));
                        if (customErrors[fieldId]) {
                          setCustomErrors((prev) => {
                            const copy = { ...prev };
                            delete copy[fieldId];
                            return copy;
                          });
                        }
                      }}
                      errors={customErrors}
                      mode="registration"
                      stageFilter="REGISTRATION"
                    />
                  </div>
                )}

              {/* Informational Notice Banner */}
              <div className="bg-[#121622] border border-white/5 rounded-xl sm:rounded-2xl p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3.5 text-[11px] sm:text-xs text-zinc-400 shadow-lg">
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white/5 flex items-center justify-center text-zinc-300 shrink-0">
                  <Info className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
                <div>
                  The student will use their <strong className="text-white">User ID</strong> (or <strong className="text-white">Email</strong>) and this <strong className="text-white">Password</strong> to log in directly.
                </div>
              </div>

              {/* Action Buttons Bar */}
              <div className="flex items-center justify-between gap-2.5 sm:gap-4 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate('/admin/students')}
                  className="w-24 sm:w-auto px-4 sm:px-6 h-10 sm:h-11 rounded-xl bg-transparent border-white/15 text-white hover:bg-white/5 text-xs sm:text-sm font-medium"
                >
                  Cancel
                </Button>

                <div className="flex items-center gap-2 sm:gap-3 flex-1 sm:flex-initial justify-end">
                  {/* Preview Button */}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleGoToPreview}
                    className="px-3 sm:px-5 h-10 sm:h-11 rounded-xl bg-[#181d2a] border-white/10 text-white hover:bg-[#202738] flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium shadow-lg"
                  >
                    <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-red-400" />
                    <span className="hidden xs:inline">Preview</span>
                    <span className="xs:hidden">Preview</span>
                  </Button>

                  {/* Register Student Button */}
                  <Button
                    type="submit"
                    disabled={isSubmitting || !!roomError}
                    className="flex-1 sm:flex-initial px-4 sm:px-6 h-10 sm:h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 transition-all"
                  >
                    <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span>{isSubmitting ? 'Registering...' : 'Register Student'}</span>
                  </Button>
                </div>
              </div>
            </form>
          </motion.div>
        ) : (
          /* =========================================================================
             VIEW 2: REVIEW & CONFIRM / PREVIEW (IMAGE 2)
             ========================================================================= */
          <motion.div
            key="preview-view"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -15 }}
            transition={{ duration: 0.25 }}
            className="space-y-6"
          >
            {/* Top Banner Row */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-red-600 flex items-center justify-center text-white shadow-lg shadow-red-600/30 shrink-0">
                  <Check className="w-6 h-6 stroke-[3]" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-white leading-tight">
                    Review & Confirm
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Please verify the student details before registration.
                  </p>
                </div>
              </div>

              {/* Edit Details Button */}
              <Button
                type="button"
                variant="outline"
                onClick={() => setViewMode('form')}
                className="h-10 px-4 rounded-xl bg-[#121622] border-white/10 text-white hover:bg-white/10 flex items-center gap-2 text-xs font-semibold shadow-md"
              >
                <Edit3 className="w-4 h-4 text-zinc-400" />
                Edit Details
              </Button>
            </div>

            {/* 2-Column Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT COLUMN: Student ID Preview */}
              <div className="lg:col-span-5 bg-[#121622] border border-white/5 rounded-2xl p-5 sm:p-6 shadow-xl space-y-4">
                <div>
                  <h3 className="text-base font-bold text-white leading-tight">
                    Student ID Preview
                  </h3>
                  <p className="text-xs text-zinc-400">
                    This is how the student ID card will look.
                  </p>
                </div>

                {/* Rendered ID Card */}
                <div className="py-2">
                  <StudentIDCard
                    ref={idCardRef}
                    name={formData.name || 'Karan Sharma'}
                    email={formData.email || 'karan@example.com'}
                    username={formData.username || 'karan123'}
                    roomNo={roomDisplayName}
                    hostel={selectedHostel || currentBranch?.code || 'Hostel'}
                    fees={formData.fees || '5000'}
                    startDate={startDate}
                  />
                </div>

                {/* Action Buttons: Download & Print */}
                <div className="space-y-2.5 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleDownloadIDCard}
                    className="w-full h-11 rounded-xl bg-[#181d2a] border-white/10 text-white hover:bg-[#202738] flex items-center justify-center gap-2 font-semibold text-xs shadow-md"
                  >
                    <Download className="w-4 h-4 text-zinc-400" />
                    Download ID Card
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handlePrintIDCard}
                    className="w-full h-11 rounded-xl bg-[#181d2a] border-white/10 text-white hover:bg-[#202738] flex items-center justify-center gap-2 font-semibold text-xs shadow-md"
                  >
                    <Printer className="w-4 h-4 text-zinc-400" />
                    Print ID Card
                  </Button>
                </div>
              </div>

              {/* RIGHT COLUMN: Complete Student Details */}
              <div className="lg:col-span-7 space-y-5">
                <div className="bg-[#121622] border border-white/5 rounded-2xl p-5 sm:p-6 shadow-xl space-y-5">
                  <div>
                    <h3 className="text-base font-bold text-white leading-tight">
                      Complete Student Details
                    </h3>
                    <p className="text-xs text-zinc-400">
                      All information entered in the registration form.
                    </p>
                  </div>

                  {/* Sub-Card 1: Personal Information */}
                  <div className="bg-[#181d2a]/70 border border-white/5 rounded-xl p-4 sm:p-5 space-y-4">
                    <div className="flex items-center gap-2.5 pb-2 border-b border-white/5">
                      <div className="w-7 h-7 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-500">
                        <User className="w-3.5 h-3.5" />
                      </div>
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                        Personal Information
                      </h4>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      {/* Full Name */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <User className="w-3.5 h-3.5 text-zinc-500" />
                          Full Name
                        </span>
                        <p className="text-sm font-semibold text-white pl-5">
                          {formData.name || 'Karan Sharma'}
                        </p>
                      </div>

                      {/* Student Email */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <Mail className="w-3.5 h-3.5 text-zinc-500" />
                          Student Email
                        </span>
                        <p className="text-sm font-semibold text-white pl-5 truncate">
                          {formData.email || 'karan@example.com'}
                        </p>
                      </div>

                      {/* User ID */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <span className="text-zinc-500 font-bold">@</span>
                          User ID (for login)
                        </span>
                        <p className="text-sm font-semibold text-white pl-5 font-mono">
                          {formData.username || 'karan123'}
                        </p>
                      </div>

                      {/* Password */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <Lock className="w-3.5 h-3.5 text-zinc-500" />
                          Password
                        </span>
                        <div className="flex items-center gap-2 pl-5">
                          <p className="text-sm font-semibold text-white font-mono">
                            {showPreviewPassword ? formData.password : '••••••••'}
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowPreviewPassword(!showPreviewPassword)}
                            className="text-zinc-500 hover:text-white transition-colors"
                            title={showPreviewPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPreviewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>

                      {/* Phone Number */}
                      <div className="space-y-1 sm:col-span-2">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <Phone className="w-3.5 h-3.5 text-zinc-500" />
                          Student Mobile Number
                        </span>
                        <p className="text-sm font-semibold text-white pl-5 font-mono">
                          +91 {formData.phone || '98765 43210'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Sub-Card 2: Parent / Guardian Details */}
                  <div className="bg-[#181d2a]/70 border border-white/5 rounded-xl p-4 sm:p-5 space-y-4">
                    <div className="flex items-center gap-2.5 pb-2 border-b border-white/5">
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                        <Users className="w-3.5 h-3.5" />
                      </div>
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                        Parent & Guardian Details
                      </h4>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <User className="w-3.5 h-3.5 text-zinc-500" />
                          Guardian Name
                        </span>
                        <p className="text-sm font-semibold text-white pl-5">
                          {formData.guardianName || 'Parent / Guardian'}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 text-zinc-500" />
                          Relationship
                        </span>
                        <p className="text-sm font-semibold text-white pl-5">
                          {formData.guardianRelation || 'Parent'}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <Phone className="w-3.5 h-3.5 text-zinc-500" />
                          Primary Guardian Mobile
                        </span>
                        <p className="text-sm font-semibold text-white pl-5 font-mono">
                          +91 {formData.guardianPhone || formData.parent_phone || 'N/A'}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <Mail className="w-3.5 h-3.5 text-zinc-500" />
                          Guardian Email
                        </span>
                        <p className="text-sm font-semibold text-white pl-5 truncate">
                          {formData.guardianEmail || 'Not provided'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Sub-Card 3: Academic & Hostel Details */}
                  <div className="bg-[#181d2a]/70 border border-white/5 rounded-xl p-4 sm:p-5 space-y-4">
                    <div className="flex items-center gap-2.5 pb-2 border-b border-white/5">
                      <div className="w-7 h-7 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-500">
                        <Home className="w-3.5 h-3.5" />
                      </div>
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                        Academic & Hostel Details
                      </h4>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      {/* Room Number */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <Bed className="w-3.5 h-3.5 text-zinc-500" />
                          Room Number
                        </span>
                        <p className="text-sm font-semibold text-white pl-5">
                          {roomDisplayName}
                        </p>
                      </div>

                      {/* Monthly Fees */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <IndianRupee className="w-3.5 h-3.5 text-zinc-500" />
                          Monthly Fees
                        </span>
                        <p className="text-sm font-semibold text-white pl-5 font-mono">
                          ₹{parseFloat(formData.fees || '5000').toLocaleString('en-IN')}
                        </p>
                      </div>

                      {/* Security Deposit */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <IndianRupee className="w-3.5 h-3.5 text-zinc-500" />
                          Security Deposit (₹)
                        </span>
                        <p className="text-sm font-semibold text-white pl-5 font-mono">
                          ₹{parseFloat(formData.securityDeposit || '0').toLocaleString('en-IN')}
                        </p>
                      </div>

                      {/* Joining Date */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <CalendarIcon className="w-3.5 h-3.5 text-zinc-500" />
                          Joining Date
                        </span>
                        <p className="text-sm font-semibold text-white pl-5">
                          {startDate ? format(startDate, 'dd MMMM yyyy') : '11 September 2026'}
                        </p>
                      </div>

                      {/* Billing Cycle Anchor */}
                      <div className="space-y-1">
                        <span className="flex items-center gap-1.5 text-zinc-400 font-medium">
                          <CalendarIcon className="w-3.5 h-3.5 text-zinc-500" />
                          Billing Cycle
                        </span>
                        <p className="text-sm font-semibold text-emerald-400 pl-5">
                          Monthly (Continuous)
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Custom Registration Details in Preview (Stage 1 only) */}
                  {effectiveForm?.form &&
                    effectiveForm.form.fields?.some(
                      (f) => !f.isSystem && !f.archived && f.enabled !== false && getEffectiveFieldStage(f) === 'REGISTRATION'
                    ) && (
                      <div className="bg-[#181d2a]/70 border border-white/5 rounded-xl p-4 sm:p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/5">
                          <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                            Additional Registration Fields (v{effectiveForm.form.version})
                          </h4>
                        </div>
                        <DynamicRegistrationRenderer
                          sections={effectiveForm.form.sections || []}
                          fields={effectiveForm.form.fields || []}
                          values={customValues}
                          onChange={() => {}}
                          mode="registration"
                          stageFilter="REGISTRATION"
                          readOnly
                        />
                      </div>
                    )}

                  {/* Informational Notice Banner */}
                  <div className="bg-[#181d2a]/50 border border-white/5 rounded-xl p-3.5 flex items-center gap-3 text-xs text-zinc-400">
                    <div className="w-6 h-6 rounded-full bg-white/5 flex items-center justify-center text-zinc-300 shrink-0">
                      <Info className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      The student will use their <strong className="text-white">User ID</strong> (or <strong className="text-white">Email</strong>) and this <strong className="text-white">Password</strong> to log in directly.
                    </div>
                  </div>

                  {/* Bottom Action Bar */}
                  <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/5">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setViewMode('form')}
                      className="px-6 h-11 rounded-xl bg-transparent border-white/10 text-white hover:bg-white/5"
                    >
                      Back
                    </Button>

                    <Button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleSubmit()}
                      className="px-7 h-11 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold shadow-lg shadow-red-600/30 flex items-center gap-2 transition-all"
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                      {isSubmitting ? 'Registering...' : 'Confirm & Register'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ReceiptsSuccessModal
        open={showReceiptsModal}
        onOpenChange={setShowReceiptsModal}
        title="Student Registration Payment Recorded"
        subtitle="Initial payment collected successfully. Receipts are available below."
        feeReceipt={createdReceipts?.feeReceipt}
        depositReceipt={createdReceipts?.depositReceipt}
      />
    </div>
  );
}

export default RegisterStudentContent;