import { useState, useEffect, useRef } from 'react';
import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { toast } from 'react-toastify';
import { Loader2, Camera, User, Mail, Phone, Home, Calendar, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useStudentProfile } from '@/hooks/useStudentProfile';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { uploadMedia } from '@/utils/uploadService';
import { getAvatarUrl } from '@/utils/imageUtils';
import { formatDateDMY } from '@/utils/dateUtils';
import { StudentPolicyLibrary } from '@/components/student/StudentPolicyLibrary';
import { StudentCustomResponsesViewer } from '@/components/registration/DynamicRegistrationRenderer';
import { getErrorMessage } from '@/utils/errorHandling';

export default function Profile() {
  const { profile: authProfile, refreshProfile, signOut } = useAuth();
  const queryClient = useQueryClient();
  const { data: student, isLoading: loading } = useStudentProfile();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    name: '',
    username: '',
    email: '',
    phone: '',
    parentPhone: '',
    roomNo: '',
    hostel: '',
    fees: 0,
    startDate: '',
    validDate: '',
    address: '',
    dob: '',
    studentCode: '',
    profilePhoto: '',
    profilePhotoFileId: '',
  });

  useEffect(() => {
    if (!student) return;
    setFormData({
      name: student.name || '',
      username: student.username || '',
      email: student.email || '',
      phone: student.phone || '',
      parentPhone: student.parentPhone || '',
      roomNo: student.roomNo || '',
      hostel: student.hostel || '',
      fees: student.fees || 0,
      startDate: student.startDate ? new Date(student.startDate).toISOString().split('T')[0] : '',
      validDate: student.validDate ? new Date(student.validDate).toISOString().split('T')[0] : '',
      address: student.address || '',
      dob: student.dob ? new Date(student.dob).toISOString().split('T')[0] : '',
      studentCode: student.studentCode || '',
      profilePhoto: student.profilePhoto || '',
      profilePhotoFileId: student.profilePhotoFileId || '',
    });
  }, [student]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/students/profile', formData);
      await Promise.all([
        refreshProfile(),
        queryClient.invalidateQueries({ queryKey: ['student-me'] }),
      ]);
      toast.success('Profile updated successfully!');
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to update profile'));
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 3 * 1024 * 1024) {
      toast.error('Profile photo size should be less than 3MB');
      return;
    }

    setUploading(true);
    try {
      const { url, fileId } = await uploadMedia(file, {
        category: 'PROFILE_PHOTO',
      });

      setFormData(prev => ({ ...prev, profilePhoto: url, profilePhotoFileId: fileId }));

      // Auto-save the photo update
      await api.put('/students/profile', { ...formData, profilePhoto: url, profilePhotoFileId: fileId });
      await Promise.all([
        refreshProfile(),
        queryClient.invalidateQueries({ queryKey: ['student-me'] }),
      ]);
      toast.success('Profile photo updated!');
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to upload photo'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/');
  };

  if (loading) {
    return (
      <DashboardLayout title="My Profile" isAdmin={false}>
        <div className="py-8"><InlineSkeletonList rows={5} /></div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="My Profile">
      <div className="max-w-3xl mx-auto space-y-6 animate-fade-in pb-12">
        <Card className="bg-card border-border overflow-hidden shadow-sm">
          <div className="h-32 bg-gradient-to-r from-primary/40 to-primary/10 relative">
            <div className="absolute -bottom-12 left-6">
              <div className="relative group">
                <div className="w-24 h-24 rounded-full border-4 border-background overflow-hidden bg-secondary flex items-center justify-center shadow-sm">
                  {formData.profilePhoto ? (
                    <img
                      src={getAvatarUrl(formData.profilePhoto, 192)}
                      alt="Profile"
                      width={96}
                      height={96}
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-10 h-10 text-muted-foreground" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer z-10"
                >
                  {uploading ? <Loader2 className="w-5 h-5 animate-spin text-white" /> : <Camera className="w-6 h-6 text-white" />}
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handlePhotoUpload}
                  accept="image/jpeg, image/png, image/webp"
                  className="hidden"
                />
              </div>
            </div>
          </div>

          <CardHeader className="pt-16 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-2xl">{formData.name}</CardTitle>
              <CardDescription className="text-base flex items-center gap-2">
                <span>@{formData.username}</span>
                {formData.hostel && <span className="text-xs bg-secondary px-2 py-0.5 rounded-md">• {formData.hostel}</span>}
                {formData.roomNo && <span className="text-xs bg-secondary px-2 py-0.5 rounded-md">• Room {formData.roomNo}</span>}
              </CardDescription>
              {formData.startDate && (
                <p className="text-xs text-muted-foreground mt-1.5 font-mono">
                  Joining Date: <strong className="text-foreground">{formatDateDMY(formData.startDate)}</strong>
                  {formData.validDate && (
                    <> • Valid Till: <strong className="text-foreground">{formatDateDMY(formData.validDate)}</strong></>
                  )}
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/student/dashboard')}
              className="gap-2 self-start sm:self-auto rounded-xl border-primary/30 hover:bg-primary/10 text-xs font-semibold"
            >
              <ShieldCheck className="w-4 h-4 text-primary" />
              Official Student ID Card
            </Button>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSave} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <Label htmlFor="name">Full Name</Label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                      id="name"
                      name="name"
                      value={formData.name}
                      onChange={handleChange}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email Address</Label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                      id="email"
                      name="email"
                      value={formData.email}
                      className="pl-9 bg-secondary/50"
                      readOnly
                      disabled
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">Email cannot be changed.</p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="username">Username</Label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                      id="username"
                      name="username"
                      value={formData.username}
                      className="pl-9 bg-secondary/50"
                      readOnly
                      disabled
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="phone">Mobile Number</Label>
                  <div className="relative">
                    <Phone className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                      id="phone"
                      name="phone"
                      value={formData.phone}
                      onChange={handleChange}
                      className="pl-9"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="parentPhone">Parent's Phone Number</Label>
                  <div className="relative">
                    <Phone className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                      id="parentPhone"
                      name="parentPhone"
                      value={formData.parentPhone}
                      onChange={handleChange}
                      className="pl-9"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="dob">Date of Birth</Label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                      id="dob"
                      name="dob"
                      type="date"
                      value={formData.dob}
                      onChange={handleChange}
                      className="pl-9"
                    />
                  </div>
                </div>

                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="address">Address</Label>
                  <div className="relative">
                    <Home className="w-4 h-4 absolute left-3 top-3 text-muted-foreground" />
                    <Input
                      id="address"
                      name="address"
                      value={formData.address}
                      onChange={handleChange}
                      className="pl-9"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={saving || uploading} className="px-8 shadow-sm">
                  {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Save Changes
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Student's Recorded Custom Registration & Profile Responses */}
        {student?._id &&
          ((student.customFieldSnapshots && student.customFieldSnapshots.length > 0) ||
            (student.customFieldFiles && student.customFieldFiles.length > 0)) && (() => {
            const regSnaps = (student.customFieldSnapshots || []).filter(
              (s) => (s.collectionStage || 'REGISTRATION') === 'REGISTRATION'
            );
            const profileSnaps = (student.customFieldSnapshots || []).filter(
              (s) => s.collectionStage === 'PROFILE_COMPLETION'
            );
            const regFiles = (student.customFieldFiles || []).filter(
              (f) => (f.collectionStage || 'REGISTRATION') === 'REGISTRATION'
            );
            const profileFiles = (student.customFieldFiles || []).filter(
              (f) => f.collectionStage === 'PROFILE_COMPLETION'
            );

            return (
              <div className="space-y-4">
                {(regSnaps.length > 0 || regFiles.length > 0) && (
                  <Card className="bg-card border-border shadow-sm">
                    <CardContent className="pt-6">
                      <StudentCustomResponsesViewer
                        studentId={student._id}
                        registrationFormVersion={student.registrationFormVersion}
                        title="Registration Information"
                        subtitle="Collected during your hostel admission."
                        snapshots={regSnaps}
                        files={regFiles}
                      />
                    </CardContent>
                  </Card>
                )}
                {(profileSnaps.length > 0 || profileFiles.length > 0) && (
                  <Card className="bg-card border-border shadow-sm">
                    <CardContent className="pt-6">
                      <StudentCustomResponsesViewer
                        studentId={student._id}
                        registrationFormVersion={student.registrationFormVersion}
                        title="Additional Student Profile Information"
                        subtitle="Submitted via Student Profile Completion."
                        snapshots={profileSnaps}
                        files={profileFiles}
                      />
                    </CardContent>
                  </Card>
                )}
              </div>
            );
          })()}

        {/* Policies & Document Library */}
        <StudentPolicyLibrary hostelName={formData.hostel || authProfile?.hostel || undefined} />

        {/* Clean Separate Logout Section */}
        <div className="flex justify-center mt-6">
          <Button
            variant="ghost"
            onClick={handleLogout}
            className="text-destructive hover:bg-destructive/10 hover:text-destructive w-full sm:w-auto px-6 py-6 rounded-xl border border-destructive/20 shadow-sm transition-all active:scale-95"
          >
            <LogOut className="w-5 h-5 mr-2" />
            <span className="font-medium text-base">Logout securely</span>
          </Button>
        </div>
      </div>
    </DashboardLayout>
  );
}
