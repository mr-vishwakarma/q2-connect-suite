import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import axios from 'axios';
import {
  UserCheck,
  UserX,
  Search,
  Download,
  CheckCircle,
  XCircle,
  Clock,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useHostel } from '@/contexts/HostelContext';
import { useDebounce } from '@/hooks/useDebounce';
import { studentService } from '@/services/api';
import { StudentApiRecord } from '@/types';
import { api } from '@/lib/api';
import { format } from 'date-fns';
import { toast } from 'react-toastify';

interface AttendanceRecord {
  _id?: string;
  userId: { _id: string; name: string; username: string } | string;
  studentId?: string;
  hostel?: string;
  date: string;
  status: 'present' | 'absent' | 'mess_off';
}

function getStudentUserId(s: StudentApiRecord): string {
  if (typeof s.userId === 'string') return s.userId || s._id;
  if (s.userId && typeof s.userId === 'object') return s.userId._id || s._id;
  return s._id;
}

export default function AttendanceManagement() {
  const { selectedHostel, currentBranch } = useHostel();
  const fallbackHostelCode =
    (selectedHostel && (selectedHostel as string) !== 'All' ? selectedHostel : '') ||
    currentBranch?.code ||
    '';
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [students, setStudents] = useState<StudentApiRecord[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, 'present' | 'absent' | 'mess_off'>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [filterStatus, setFilterStatus] = useState<'all' | 'present' | 'absent' | 'mess_off'>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadAttendanceData = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      setIsLoading(true);
      setLoadError(null);
      const hostelParam = (selectedHostel as string) !== 'All' ? selectedHostel : undefined;
      const [studentsRes, attRes] = await Promise.all([
        studentService.getStudents({ hostel: hostelParam }, { signal: controller.signal }),
        api.get('/attendance', {
          params: { hostel: hostelParam, date: selectedDate },
          signal: controller.signal,
        }),
      ]);

      if (controller.signal.aborted) return;

      if (studentsRes.success && Array.isArray(studentsRes.data)) {
        setStudents(studentsRes.data);
      }

      const map: Record<string, 'present' | 'absent' | 'mess_off'> = {};
      if (attRes.data?.success && Array.isArray(attRes.data.data)) {
        attRes.data.data.forEach((rec: AttendanceRecord) => {
          const uId = typeof rec.userId === 'object' && rec.userId ? rec.userId._id : (rec.userId as string);
          map[uId] = rec.status;
        });
      }
      setAttendanceRecords(map);
    } catch (error) {
      if (axios.isCancel(error) || controller.signal.aborted) return;
      console.error('Failed to load attendance:', error);
      setLoadError('Failed to load attendance records. Please try again.');
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [selectedHostel, selectedDate]);

  useEffect(() => {
    loadAttendanceData();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [loadAttendanceData]);

  const handleMarkAttendance = async (
    userId: string,
    studentId: string,
    status: 'present' | 'absent',
    studentHostel?: string
  ) => {
    // Optimistic UI update
    setAttendanceRecords((prev) => ({ ...prev, [userId]: status }));

    try {
      const res = await api.post('/attendance', {
        userId,
        studentId,
        hostel: studentHostel || fallbackHostelCode,
        date: selectedDate,
        status,
      });

      if (res.data?.success) {
        toast.success(`Marked ${status}`);
      }
    } catch {
      toast.error('Failed to update attendance');
      loadAttendanceData();
    }
  };

  const handleMarkAllPresent = async () => {
    if (students.length === 0) {
      toast.info('No residents to mark present.');
      return;
    }

    const records = students.map((s) => ({
      userId: getStudentUserId(s),
      studentId: s._id,
      hostel: s.hostel || fallbackHostelCode,
      date: selectedDate,
      status: 'present' as const,
    }));

    try {
      await api.post('/attendance/bulk', {
        date: selectedDate,
        hostel: fallbackHostelCode || undefined,
        records,
      });
      toast.success('All residents marked Present for today!');
      loadAttendanceData();
    } catch {
      toast.error('Failed to mark all present');
    }
  };

  const exportAttendanceCSV = () => {
    const csvContent = [
      ['Student Name', 'Room No', 'Hostel Branch', 'Date', 'Status'].join(','),
      ...students.map((s) => {
        const uId = getStudentUserId(s);
        const status = attendanceRecords[uId] || 'unmarked';
        return [
          s.name,
          s.roomNo || 'N/A',
          s.hostel || selectedHostel,
          selectedDate,
          status.toUpperCase(),
        ].join(',');
      }),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${selectedHostel}-${selectedDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const { presentCount, absentCount, messOffCount, totalCount, attendanceRate } = useMemo(() => {
    let present = 0;
    let absent = 0;
    let messOff = 0;
    for (let i = 0; i < students.length; i++) {
      const s = students[i];
      const status = attendanceRecords[getStudentUserId(s)];
      if (status === 'present') present++;
      else if (status === 'absent') absent++;
      else if (status === 'mess_off') messOff++;
    }
    const total = students.length;
    const rate = total > 0 ? ((present / total) * 100).toFixed(1) : '0';
    return {
      presentCount: present,
      absentCount: absent,
      messOffCount: messOff,
      totalCount: total,
      attendanceRate: rate,
    };
  }, [students, attendanceRecords]);

  const filteredStudents = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    return students.filter((s) => {
      const uId = getStudentUserId(s);
      const currentStatus = attendanceRecords[uId] || 'unmarked';
      const matchesSearch =
        !query ||
        (s.name && s.name.toLowerCase().includes(query)) ||
        (s.roomNo && s.roomNo.includes(query));
      if (!matchesSearch) return false;

      if (filterStatus === 'present') return currentStatus === 'present';
      if (filterStatus === 'absent') return currentStatus === 'absent';
      if (filterStatus === 'mess_off') return currentStatus === 'mess_off';
      return true;
    });
  }, [students, attendanceRecords, debouncedSearch, filterStatus]);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Daily Attendance & Gate Pass Register</h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Track student check-ins, roll calls, evening gate passes, and mess-off leaves.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bg-card border border-border/80 text-foreground text-xs rounded-xl px-3 py-2"
          />
          <Button onClick={handleMarkAllPresent} size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs">
            <CheckCircle className="w-3.5 h-3.5 mr-1.5" />
            Mark All Present
          </Button>
          <Button onClick={exportAttendanceCSV} variant="outline" size="sm" className="text-xs">
            <Download className="w-3.5 h-3.5 mr-1.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/60 bg-gradient-to-br from-emerald-950/20 to-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase">Present Today</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-emerald-400">
              {presentCount} <span className="text-xs text-muted-foreground font-normal">/ {totalCount}</span>
            </div>
            <p className="text-[11px] text-emerald-400 mt-1 font-semibold">{attendanceRate}% Rate</p>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-gradient-to-br from-rose-950/20 to-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase">Absent</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-rose-400">{absentCount}</div>
            <p className="text-[11px] text-muted-foreground mt-1">Unexcused absence</p>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-gradient-to-br from-amber-950/20 to-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase">On Approved Leave</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-amber-400">{messOffCount}</div>
            <p className="text-[11px] text-muted-foreground mt-1">Mess off / Gate Pass</p>
          </CardContent>
        </Card>

        <Card className="border-border/60">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground uppercase">Total Registered</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-black text-foreground">{totalCount}</div>
            <p className="text-[11px] text-muted-foreground mt-1">{selectedHostel || 'All Branches'}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search resident name or room..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 w-full sm:w-auto">
          <Button
            size="sm"
            variant={filterStatus === 'all' ? 'default' : 'outline'}
            onClick={() => setFilterStatus('all')}
            className="text-xs rounded-full h-8"
          >
            All ({students.length})
          </Button>
          <Button
            size="sm"
            variant={filterStatus === 'present' ? 'default' : 'outline'}
            onClick={() => setFilterStatus('present')}
            className="text-xs rounded-full h-8"
          >
            Present ({presentCount})
          </Button>
          <Button
            size="sm"
            variant={filterStatus === 'absent' ? 'destructive' : 'outline'}
            onClick={() => setFilterStatus('absent')}
            className="text-xs rounded-full h-8"
          >
            Absent ({absentCount})
          </Button>
          <Button
            size="sm"
            variant={filterStatus === 'mess_off' ? 'default' : 'outline'}
            onClick={() => setFilterStatus('mess_off')}
            className="text-xs rounded-full h-8"
          >
            Leave / Mess-Off ({messOffCount})
          </Button>
        </div>
      </div>

      {/* Error Banner */}
      {loadError && (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-4 flex items-center justify-between gap-3 text-xs text-destructive">
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={loadAttendanceData} className="h-7 px-2.5 text-xs shrink-0 gap-1">
              <RefreshCw className="w-3 h-3" />
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Attendance Roll Call Table */}
      <Card className="border-border/60 overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="border-border hover:bg-secondary/50">
                <TableHead className="text-foreground font-bold">Resident</TableHead>
                <TableHead className="text-foreground font-bold">Room</TableHead>
                <TableHead className="text-foreground font-bold">Phone</TableHead>
                <TableHead className="text-foreground font-bold">Branch</TableHead>
                <TableHead className="text-foreground font-bold">Current Status</TableHead>
                <TableHead className="text-foreground font-bold text-right">Roll Call Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx} className="border-border animate-pulse">
                    <TableCell>
                      <div className="h-4 w-32 bg-secondary/60 rounded" />
                    </TableCell>
                    <TableCell>
                      <div className="h-4 w-12 bg-secondary/60 rounded" />
                    </TableCell>
                    <TableCell>
                      <div className="h-4 w-24 bg-secondary/60 rounded" />
                    </TableCell>
                    <TableCell>
                      <div className="h-4 w-16 bg-secondary/60 rounded" />
                    </TableCell>
                    <TableCell>
                      <div className="h-4 w-20 bg-secondary/60 rounded" />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="h-8 w-24 bg-secondary/60 rounded ml-auto" />
                    </TableCell>
                  </TableRow>
                ))
              ) : filteredStudents.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-muted-foreground text-xs">
                    No residents found matching criteria.
                  </TableCell>
                </TableRow>
              ) : (
                filteredStudents.map((student) => {
                  const uId = getStudentUserId(student);
                  const currentStatus = attendanceRecords[uId] || 'unmarked';

                  return (
                    <TableRow key={student._id} className="border-border hover:bg-secondary/30 content-visibility-auto">
                      <TableCell className="font-semibold text-foreground text-sm">
                        {student.name}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs font-mono">
                        {student.roomNo || 'N/A'}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {student.phone || 'N/A'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px]">
                          {student.hostel || fallbackHostelCode || 'N/A'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {currentStatus === 'present' && (
                          <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 text-xs">
                            <CheckCircle className="w-3 h-3 mr-1" /> Present
                          </Badge>
                        )}
                        {currentStatus === 'absent' && (
                          <Badge variant="destructive" className="text-xs">
                            <XCircle className="w-3 h-3 mr-1" /> Absent
                          </Badge>
                        )}
                        {currentStatus === 'mess_off' && (
                          <Badge className="bg-amber-500/20 text-amber-400 border-amber-500/30 text-xs">
                            <Clock className="w-3 h-3 mr-1" /> On Leave
                          </Badge>
                        )}
                        {currentStatus === 'unmarked' && (
                          <Badge variant="outline" className="text-xs text-muted-foreground">
                            Unmarked
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            onClick={() => handleMarkAttendance(uId, student._id, 'present', student.hostel)}
                            className={`text-xs px-2.5 h-7 ${
                              currentStatus === 'present'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-secondary text-foreground hover:bg-emerald-600 hover:text-white'
                            }`}
                          >
                            <UserCheck className="w-3 h-3 mr-1" />
                            Present
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => handleMarkAttendance(uId, student._id, 'absent', student.hostel)}
                            className={`text-xs px-2.5 h-7 ${
                              currentStatus === 'absent'
                                ? 'bg-rose-600 text-white'
                                : 'bg-secondary text-foreground hover:bg-rose-600 hover:text-white'
                            }`}
                          >
                            <UserX className="w-3 h-3 mr-1" />
                            Absent
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
