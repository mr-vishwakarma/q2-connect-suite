import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { StudentCustomResponsesViewer } from '@/components/registration/DynamicRegistrationRenderer';
import type {
  CollectionStage,
  ProfileCompletionStatus,
} from '@/services/api/registrationForm.service';
import type {
  Room,
  StudentCustomFieldFile,
  StudentResidencyStatus,
} from '@/types';

export interface EditStudentFormState {
  name: string;
  room_no: string;
  floor?: string;
  fees: string;
  username: string;
  email?: string;
  phone?: string;
  address?: string;
  dob?: string;
  course?: string;
  yearSemester?: string;
  status?: StudentResidencyStatus;
  guardianName?: string;
  guardianRelationship?: string;
  guardianPhone?: string;
  guardianAlternatePhone?: string;
  guardianEmail?: string;
  roomChangeReason?: string;
  startDate?: Date;
  endDate?: Date;
}

interface EditStudentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editForm: EditStudentFormState;
  setEditForm: React.Dispatch<React.SetStateAction<EditStudentFormState>>;
  editStartDate: Date | undefined;
  setEditStartDate: (date: Date | undefined) => void;
  editEndDate: Date | undefined;
  setEditEndDate: (date: Date | undefined) => void;
  onSubmit: (e: React.FormEvent) => void;
  submitting: boolean;
  studentId?: string;
  hostel?: string;
  currentRoomNo?: string;
  registrationFormVersion?: number | null;
  profileCompletionStatus?: ProfileCompletionStatus;
  profileCompletionPercentage?: number;
  profileCompletionSubmittedAt?: string | null;
  profileCompletionUpdatedAt?: string | null;
  customFields?: Record<string, unknown>;
  profileCustomFields?: Record<string, unknown>;
  customFieldSnapshots?: Array<{
    fieldId: string;
    label: string;
    type: string;
    sectionTitle?: string;
    collectionStage?: CollectionStage;
    value?: unknown;
    confidential?: boolean;
  }>;
  customFieldFiles?: StudentCustomFieldFile[];
}

function renderProfileBadge(status?: ProfileCompletionStatus, percentage?: number) {
  switch (status) {
    case 'SUBMITTED':
      return (
        <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 text-[10px]">
          Profile Completed
        </Badge>
      );
    case 'IN_PROGRESS':
      return (
        <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 text-[10px]">
          In Progress ({percentage ?? 0}%)
        </Badge>
      );
    case 'PENDING':
      return (
        <Badge className="bg-primary/15 text-primary border-primary/30 text-[10px]">
          Pending Completion
        </Badge>
      );
    case 'NEEDS_UPDATE':
      return (
        <Badge className="bg-rose-500/15 text-rose-300 border-rose-500/30 text-[10px]">
          Needs Update
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-[10px] text-muted-foreground">
          Not Required
        </Badge>
      );
  }
}

export function EditStudentDialog({
  open,
  onOpenChange,
  editForm,
  setEditForm,
  editStartDate,
  setEditStartDate,
  editEndDate,
  setEditEndDate,
  onSubmit,
  submitting,
  studentId,
  hostel,
  currentRoomNo,
  registrationFormVersion,
  profileCompletionStatus,
  profileCompletionPercentage,
  profileCompletionSubmittedAt,
  profileCompletionUpdatedAt,
  customFields,
  profileCustomFields,
  customFieldSnapshots,
  customFieldFiles,
}: EditStudentDialogProps) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);

  useEffect(() => {
    if (!open || !hostel) {
      setRooms([]);
      return;
    }
    let cancelled = false;
    const loadRooms = async () => {
      try {
        setRoomsLoading(true);
        const res = await api.get('/rooms', { params: { hostel, limit: 100 } });
        if (!cancelled && res.data?.success && Array.isArray(res.data.data)) {
          setRooms(res.data.data as Room[]);
        }
      } catch {
        if (!cancelled) setRooms([]);
      } finally {
        if (!cancelled) setRoomsLoading(false);
      }
    };
    loadRooms();
    return () => {
      cancelled = true;
    };
  }, [open, hostel]);

  const regSnaps = (customFieldSnapshots || []).filter(
    (s) => (s.collectionStage || 'REGISTRATION') === 'REGISTRATION'
  );
  const profileSnaps = (customFieldSnapshots || []).filter(
    (s) => s.collectionStage === 'PROFILE_COMPLETION'
  );
  const regFiles = (customFieldFiles || []).filter(
    (f) => (f.collectionStage || 'REGISTRATION') === 'REGISTRATION'
  );
  const profileFiles = (customFieldFiles || []).filter(
    (f) => f.collectionStage === 'PROFILE_COMPLETION'
  );
  const hasStage1Custom = Boolean(
    regSnaps.length > 0 || regFiles.length > 0 || (customFields && Object.keys(customFields).length > 0)
  );
  const hasStage2Custom = Boolean(
    profileSnaps.length > 0 ||
      profileFiles.length > 0 ||
      (profileCustomFields && Object.keys(profileCustomFields).length > 0) ||
      (profileCompletionStatus && profileCompletionStatus !== 'NOT_REQUIRED')
  );

  const lastProfileTimestamp = profileCompletionSubmittedAt || profileCompletionUpdatedAt;
  const formattedProfileDate = lastProfileTimestamp
    ? (() => {
        try {
          return format(new Date(lastProfileTimestamp), 'dd MMM yyyy, hh:mm a');
        } catch {
          return '';
        }
      })()
    : '';

  const isRoomChanged = (editForm.room_no || '') !== (currentRoomNo || '');
  const roomOptions = [...rooms];
  if (editForm.room_no && !roomOptions.some((r) => r.roomNumber === editForm.room_no)) {
    roomOptions.unshift({
      roomNumber: editForm.room_no,
      hostel: (hostel || '') as Room['hostel'],
      capacity: 0,
      occupiedCount: 0,
      status: 'available',
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border w-[calc(100vw-1rem)] sm:max-w-2xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-foreground">Edit Student Profile</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-5 mt-3">
          {/* Core Identity & Contact */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Personal & Contact Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-name" className="text-xs text-foreground">Full Name *</Label>
                <Input
                  id="edit-name"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  required
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-username" className="text-xs text-foreground">User ID *</Label>
                <Input
                  id="edit-username"
                  value={editForm.username}
                  onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                  required
                  className="bg-secondary border-border h-9 text-sm font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-phone" className="text-xs text-foreground">Phone Number</Label>
                <Input
                  id="edit-phone"
                  value={editForm.phone || ''}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  placeholder="Student mobile"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-email" className="text-xs text-foreground">Email Address</Label>
                <Input
                  id="edit-email"
                  type="email"
                  value={editForm.email || ''}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  placeholder="student@example.com"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-dob" className="text-xs text-foreground">Date of Birth</Label>
                <Input
                  id="edit-dob"
                  type="date"
                  value={editForm.dob || ''}
                  onChange={(e) => setEditForm({ ...editForm, dob: e.target.value })}
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-status" className="text-xs text-foreground">Residency Status</Label>
                <Select
                  value={editForm.status || 'ACTIVE'}
                  onValueChange={(val) =>
                    setEditForm({ ...editForm, status: val as StudentResidencyStatus })
                  }
                >
                  <SelectTrigger id="edit-status" className="bg-secondary border-border h-9 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ACTIVE">Active</SelectItem>
                    <SelectItem value="FORMER_RESIDENT">Former Resident</SelectItem>
                    <SelectItem value="SUSPENDED">Suspended</SelectItem>
                    <SelectItem value="ALUMNI">Alumni</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="edit-address" className="text-xs text-foreground">Permanent Address</Label>
                <Textarea
                  id="edit-address"
                  rows={2}
                  value={editForm.address || ''}
                  onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                  placeholder="Street, city, state, pincode"
                  className="bg-secondary border-border text-sm resize-y"
                />
              </div>
            </div>
          </div>

          {/* Guardian & Emergency */}
          <div className="space-y-3 pt-3 border-t border-border/60">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Guardian & Emergency Contact
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-guardian-name" className="text-xs text-foreground">Guardian Name</Label>
                <Input
                  id="edit-guardian-name"
                  value={editForm.guardianName || ''}
                  onChange={(e) => setEditForm({ ...editForm, guardianName: e.target.value })}
                  placeholder="Full name"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-guardian-rel" className="text-xs text-foreground">Relationship</Label>
                <Input
                  id="edit-guardian-rel"
                  value={editForm.guardianRelationship || ''}
                  onChange={(e) =>
                    setEditForm({ ...editForm, guardianRelationship: e.target.value })
                  }
                  placeholder="Parent / Guardian"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-guardian-phone" className="text-xs text-foreground">Guardian Phone</Label>
                <Input
                  id="edit-guardian-phone"
                  value={editForm.guardianPhone || ''}
                  onChange={(e) => setEditForm({ ...editForm, guardianPhone: e.target.value })}
                  placeholder="Primary contact"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-guardian-alt" className="text-xs text-foreground">Alternate Phone</Label>
                <Input
                  id="edit-guardian-alt"
                  value={editForm.guardianAlternatePhone || ''}
                  onChange={(e) =>
                    setEditForm({ ...editForm, guardianAlternatePhone: e.target.value })
                  }
                  placeholder="Optional backup number"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="edit-guardian-email" className="text-xs text-foreground">Guardian Email</Label>
                <Input
                  id="edit-guardian-email"
                  type="email"
                  value={editForm.guardianEmail || ''}
                  onChange={(e) => setEditForm({ ...editForm, guardianEmail: e.target.value })}
                  placeholder="guardian@example.com"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Academic */}
          <div className="space-y-3 pt-3 border-t border-border/60">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Academic Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-course" className="text-xs text-foreground">Course / Program</Label>
                <Input
                  id="edit-course"
                  value={editForm.course || ''}
                  onChange={(e) => setEditForm({ ...editForm, course: e.target.value })}
                  placeholder="e.g. B.Tech CSE"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-year-sem" className="text-xs text-foreground">Year / Semester</Label>
                <Input
                  id="edit-year-sem"
                  value={editForm.yearSemester || ''}
                  onChange={(e) => setEditForm({ ...editForm, yearSemester: e.target.value })}
                  placeholder="e.g. 2nd Year / Sem 4"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Hostel, Room & Fees */}
          <div className="space-y-3 pt-3 border-t border-border/60">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Hostel, Room & Billing
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-room" className="text-xs text-foreground">Room Assignment</Label>
                {roomOptions.length > 0 ? (
                  <Select
                    value={editForm.room_no || '__unassigned__'}
                    onValueChange={(val) =>
                      setEditForm({
                        ...editForm,
                        room_no: val === '__unassigned__' ? '' : val,
                      })
                    }
                  >
                    <SelectTrigger id="edit-room" className="bg-secondary border-border h-9 text-sm">
                      <SelectValue placeholder={roomsLoading ? 'Loading rooms...' : 'Select room'} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__unassigned__">Unassigned</SelectItem>
                      {roomOptions.map((room) => {
                        const isCurrent = room.roomNumber === currentRoomNo;
                        const isFull = room.capacity > 0 && room.occupiedCount >= room.capacity;
                        return (
                          <SelectItem
                            key={room._id || room.roomNumber}
                            value={room.roomNumber}
                            disabled={isFull && !isCurrent}
                          >
                            Room {room.roomNumber}
                            {room.capacity > 0 ? ` (${room.occupiedCount}/${room.capacity})` : ''}
                            {isCurrent ? ' • Current' : isFull ? ' • Full' : ' • Available'}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="edit-room"
                    value={editForm.room_no}
                    onChange={(e) => setEditForm({ ...editForm, room_no: e.target.value })}
                    placeholder={roomsLoading ? 'Loading rooms...' : 'Enter room number'}
                    className="bg-secondary border-border h-9 text-sm"
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-floor" className="text-xs text-foreground">Floor</Label>
                <Input
                  id="edit-floor"
                  value={editForm.floor || ''}
                  onChange={(e) => setEditForm({ ...editForm, floor: e.target.value })}
                  placeholder="e.g. 2nd Floor"
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              {isRoomChanged && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="edit-room-reason" className="text-xs text-foreground">
                    Room Change Reason
                  </Label>
                  <Input
                    id="edit-room-reason"
                    value={editForm.roomChangeReason || ''}
                    onChange={(e) =>
                      setEditForm({ ...editForm, roomChangeReason: e.target.value })
                    }
                    placeholder="Recorded in room transfer history"
                    className="bg-secondary border-border h-9 text-sm"
                  />
                </div>
              )}
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="edit-fees" className="text-xs text-foreground">Monthly Fees (₹)</Label>
                <Input
                  id="edit-fees"
                  type="number"
                  value={editForm.fees}
                  onChange={(e) => setEditForm({ ...editForm, fees: e.target.value })}
                  className="bg-secondary border-border h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-foreground">Start Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        'w-full justify-start text-left font-normal bg-secondary border-border h-9 text-sm',
                        !editStartDate && 'text-muted-foreground'
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {editStartDate ? format(editStartDate, 'PPP') : 'Select date'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={editStartDate}
                      onSelect={setEditStartDate}
                      initialFocus
                      className="p-3 pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-foreground">End Date</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        'w-full justify-start text-left font-normal bg-secondary border-border h-9 text-sm',
                        !editEndDate && 'text-muted-foreground'
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {editEndDate ? format(editEndDate, 'PPP') : 'Select date'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={editEndDate}
                      onSelect={setEditEndDate}
                      initialFocus
                      className="p-3 pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </div>

          <Button type="submit" className="w-full h-10" disabled={submitting}>
            {submitting ? 'Updating...' : 'Save Changes'}
          </Button>

          {studentId && hasStage1Custom && (
            <div className="pt-3 border-t border-border">
              <StudentCustomResponsesViewer
                studentId={studentId}
                registrationFormVersion={registrationFormVersion}
                title="1. Registration Information"
                subtitle="Collected during admin admission."
                customFields={customFields}
                snapshots={regSnaps}
                files={regFiles}
              />
            </div>
          )}
          {studentId && hasStage2Custom && (
            <div className="pt-3 border-t border-border space-y-2">
              {profileSnaps.length > 0 ||
              profileFiles.length > 0 ||
              (profileCustomFields && Object.keys(profileCustomFields).length > 0) ? (
                <StudentCustomResponsesViewer
                  studentId={studentId}
                  registrationFormVersion={registrationFormVersion}
                  title="2. Additional Student Profile Information"
                  subtitle={
                    formattedProfileDate
                      ? `Last updated: ${formattedProfileDate}`
                      : 'Collected via Student Profile Completion.'
                  }
                  statusBadge={renderProfileBadge(
                    profileCompletionStatus,
                    profileCompletionPercentage
                  )}
                  profileCustomFields={profileCustomFields}
                  snapshots={profileSnaps}
                  files={profileFiles}
                />
              ) : (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-border bg-secondary/20">
                  <div>
                    <p className="text-xs font-semibold text-foreground">
                      2. Additional Student Profile Information
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Student has not submitted Stage 2 profile answers yet.
                    </p>
                  </div>
                  {renderProfileBadge(profileCompletionStatus, profileCompletionPercentage)}
                </div>
              )}
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
