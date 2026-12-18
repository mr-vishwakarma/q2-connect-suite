import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import React from 'react';

import { StudentCustomResponsesViewer } from '@/components/registration/DynamicRegistrationRenderer';
import type {
  CollectionStage,
  CustomFileAttachment,
  ProfileCompletionStatus,
} from '@/services/api/registrationForm.service';

export interface EditStudentFormState {
  name: string;
  room_no: string;
  fees: string;
  username: string;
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
  registrationFormVersion?: number | null;
  profileCompletionStatus?: ProfileCompletionStatus;
  profileCompletionPercentage?: number;
  profileCompletionSubmittedAt?: string | null;
  profileCompletionUpdatedAt?: string | null;
  customFieldSnapshots?: Array<{
    fieldId: string;
    label: string;
    type: string;
    sectionTitle?: string;
    collectionStage?: CollectionStage;
    value: unknown;
    confidential?: boolean;
  }>;
  customFieldFiles?: CustomFileAttachment[];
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
  registrationFormVersion,
  profileCompletionStatus,
  profileCompletionPercentage,
  profileCompletionSubmittedAt,
  profileCompletionUpdatedAt,
  customFieldSnapshots,
  customFieldFiles,
}: EditStudentDialogProps) {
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-foreground">Edit Student</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4 mt-4">
          <div className="space-y-2">
            <Label htmlFor="edit-name" className="text-foreground">Name</Label>
            <Input
              id="edit-name"
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              required
              className="bg-secondary border-border"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-username" className="text-foreground">User ID</Label>
            <Input
              id="edit-username"
              value={editForm.username}
              onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
              required
              className="bg-secondary border-border"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-room" className="text-foreground">Room Number</Label>
            <Input
              id="edit-room"
              value={editForm.room_no}
              onChange={(e) => setEditForm({ ...editForm, room_no: e.target.value })}
              className="bg-secondary border-border"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-fees" className="text-foreground">Monthly Fees</Label>
            <Input
              id="edit-fees"
              type="number"
              value={editForm.fees}
              onChange={(e) => setEditForm({ ...editForm, fees: e.target.value })}
              className="bg-secondary border-border"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-foreground">Start Date</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal bg-secondary border-border",
                    !editStartDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {editStartDate ? format(editStartDate, "PPP") : "Select date"}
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
          <div className="space-y-2">
            <Label className="text-foreground">End Date</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal bg-secondary border-border",
                    !editEndDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {editEndDate ? format(editEndDate, "PPP") : "Select date"}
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
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Updating...' : 'Save Changes'}
          </Button>
          {studentId && (regSnaps.length > 0 || regFiles.length > 0) && (
            <div className="pt-3 border-t border-border">
              <StudentCustomResponsesViewer
                studentId={studentId}
                registrationFormVersion={registrationFormVersion}
                title="1. Registration Information"
                subtitle="Collected during admin admission."
                snapshots={regSnaps}
                files={regFiles}
              />
            </div>
          )}
          {studentId &&
            (profileSnaps.length > 0 ||
              profileFiles.length > 0 ||
              (profileCompletionStatus && profileCompletionStatus !== 'NOT_REQUIRED')) && (
              <div className="pt-3 border-t border-border space-y-2">
                {profileSnaps.length > 0 || profileFiles.length > 0 ? (
                  <StudentCustomResponsesViewer
                    studentId={studentId}
                    registrationFormVersion={registrationFormVersion}
                    title="2. Additional Student Profile Information"
                    subtitle={formattedProfileDate ? `Last updated: ${formattedProfileDate}` : 'Collected via Student Profile Completion.'}
                    statusBadge={renderProfileBadge(profileCompletionStatus, profileCompletionPercentage)}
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
