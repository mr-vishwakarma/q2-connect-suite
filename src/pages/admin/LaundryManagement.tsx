import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Calendar as CalendarIcon,
  Trash2,
  Search,
  Shirt,
  Clock,
  Wrench,
  CheckCircle2,
  AlertCircle,
  Sliders,
  Save,
  Check,
} from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { toast } from 'react-toastify';
import { api } from '@/lib/api';
import { useHostel } from '@/contexts/HostelContext';
import { getErrorMessage } from '@/utils/errorHandling';
import { laundryService, LaundryConfig } from '@/services/api/laundry.service';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface Booking {
  _id: string;
  timeSlot: string;
  machineNumber?: number;
  status: string;
  notes?: string;
  student?: {
    _id?: string;
    name?: string;
    roomNo?: string;
    phone?: string;
    email?: string;
  };
}

const ALL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function formatSlotTo12Hour(slot: string): string {
  const [start24, end24] = slot.split('-');
  const to12 = (timeStr: string) => {
    const [h, m] = (timeStr || '00:00').split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 || 12;
    return `${hour12}:${m < 10 ? '0' : ''}${m} ${ampm}`;
  };
  return `${to12(start24)} – ${to12(end24)}`;
}

export default function LaundryManagement() {
  const { selectedHostel, currentBranch } = useHostel();
  const [date, setDate] = useState<Date>(new Date());
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [operatingHours, setOperatingHours] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [blockingSlot, setBlockingSlot] = useState<string | null>(null);

  // Configuration state
  const [config, setConfig] = useState<LaundryConfig>({
    operatingDays: ALL_DAYS,
    openingTime: '06:00',
    closingTime: '22:00',
    slotDurationMinutes: 60,
    capacityPerSlot: 2,
    maxBookingsPerWeek: 2,
    advanceBookingDays: 7,
    cancellationCutoffHours: 2,
    closedDates: [],
    isActive: true,
  });
  const [configLoading, setConfigLoading] = useState(false);
  const [configSaving, setConfigSaving] = useState(false);

  const fetchBookings = useCallback(async (selectedDate: Date) => {
    try {
      setLoading(true);
      const dateStr = format(selectedDate, 'yyyy-MM-dd');
      const response = await laundryService.getLaundrySlots({
        date: dateStr,
        hostel: selectedHostel,
      });
      if (response.success && response.data) {
        const d = response.data;
        setBookings(d.bookings || []);
        setOperatingHours(d.operatingHours || []);
        if (d.config) {
          setConfig(d.config);
        }
      }
    } catch {
      toast.error('Failed to fetch laundry bookings');
    } finally {
      setLoading(false);
    }
  }, [selectedHostel]);

  const fetchConfig = useCallback(async () => {
    try {
      setConfigLoading(true);
      const res = await laundryService.getLaundryConfig(selectedHostel);
      if (res.success && res.data?.config) {
        setConfig(res.data.config);
      }
    } catch {
      console.error('Failed to load laundry config');
    } finally {
      setConfigLoading(false);
    }
  }, [selectedHostel]);

  useEffect(() => {
    fetchBookings(date);
    fetchConfig();
  }, [date, fetchBookings, fetchConfig]);

  const handleCancelBooking = async (id: string, studentName?: string) => {
    if (!window.confirm(`Are you sure you want to cancel the wash booking for ${studentName || 'this student'}?`)) return;
    try {
      const response = await laundryService.cancelLaundrySlot(id);
      if (response.success) {
        toast.success('Booking cancelled successfully');
        fetchBookings(date);
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to cancel booking'));
    }
  };

  const handleToggleMaintenance = async (timeSlot: string) => {
    try {
      setBlockingSlot(timeSlot);
      const dateStr = format(date, 'yyyy-MM-dd');
      const res = await laundryService.toggleMaintenanceBlock({
        date: dateStr,
        timeSlot,
        hostel: selectedHostel,
        notes: 'Machine Maintenance',
      });
      if (res.success) {
        toast.success(res.message || 'Maintenance slot updated');
        fetchBookings(date);
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to toggle maintenance'));
    } finally {
      setBlockingSlot(null);
    }
  };

  const handleSaveConfig = async () => {
    try {
      setConfigSaving(true);
      const res = await laundryService.updateLaundryConfig({
        ...config,
        hostel: selectedHostel,
      });
      if (res.success) {
        toast.success('Branch laundry configuration saved successfully!');
        fetchBookings(date);
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to save laundry configuration'));
    } finally {
      setConfigSaving(false);
    }
  };

  const toggleOperatingDay = (day: string) => {
    setConfig((prev) => {
      const days = prev.operatingDays.includes(day)
        ? prev.operatingDays.filter((d) => d !== day)
        : [...prev.operatingDays, day];
      return { ...prev, operatingDays: days.length > 0 ? days : prev.operatingDays };
    });
  };

  const filteredBookings = useMemo(() => {
    const s = searchTerm.toLowerCase();
    if (!s) return bookings;
    return bookings.filter((b) => {
      const name = b.student?.name?.toLowerCase() || '';
      const room = b.student?.roomNo?.toLowerCase() || '';
      const slot = b.timeSlot.toLowerCase();
      return name.includes(s) || room.includes(s) || slot.includes(s);
    });
  }, [bookings, searchTerm]);

  const { bookedSlotsCount, maintenanceCount, totalSlotsCapacity, availableCount } = useMemo(() => {
    const booked = bookings.filter((b) => b.status === 'booked').length;
    const maintenance = bookings.filter((b) => b.status === 'maintenance').length;
    const totalCap = (operatingHours.length || 16) * (config.capacityPerSlot || 1);
    return {
      bookedSlotsCount: booked,
      maintenanceCount: maintenance,
      totalSlotsCapacity: totalCap,
      availableCount: Math.max(0, totalCap - booked - maintenance),
    };
  }, [bookings, operatingHours.length, config.capacityPerSlot]);

  return (
    <div className="space-y-6 animate-fade-in max-w-7xl mx-auto pb-10">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20 flex items-center justify-center font-bold">
            <Shirt className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Laundry Management</h1>
            <p className="text-xs text-muted-foreground">
              Configure branch washing machine timings, slot capacity, and manage student reservations.
            </p>
          </div>
        </div>

        {/* Date Selector */}
        <div className="flex items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="justify-start text-left font-normal h-9 text-xs gap-2 min-w-[180px] bg-card border-border"
              >
                <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                <span>{format(date, 'EEE, MMMM dd, yyyy')}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <Calendar
                mode="single"
                selected={date}
                onSelect={(d) => d && setDate(d)}
                initialFocus
                className="p-3"
              />
            </PopoverContent>
          </Popover>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDate(new Date())}
            className="text-xs h-9"
          >
            Today
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="bookings" className="space-y-6">
        <TabsList className="bg-white/[0.04] border border-white/[0.08] p-1">
          <TabsTrigger value="bookings" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Clock className="w-3.5 h-3.5" />
            Live Schedule &amp; Bookings
          </TabsTrigger>
          <TabsTrigger value="config" className="text-xs font-semibold gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">
            <Sliders className="w-3.5 h-3.5" />
            Branch Timings &amp; Capacity
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: BOOKINGS */}
        <TabsContent value="bookings" className="space-y-6 mt-4">
          {/* Quick Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4 border-border/80 bg-card">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground uppercase font-semibold">Total Capacity</span>
                <Shirt className="w-4 h-4 text-primary" />
              </div>
              <div className="text-2xl font-black text-foreground mt-1">{totalSlotsCapacity}</div>
              <p className="text-[11px] text-muted-foreground mt-0.5">{config.capacityPerSlot} machine(s) × {operatingHours.length} slots</p>
            </Card>

            <Card className="p-4 border-border/80 bg-card">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground uppercase font-semibold">Booked Wash Slots</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl font-black text-primary mt-1">{bookedSlotsCount}</div>
              <p className="text-[11px] text-muted-foreground mt-0.5">Active reservations</p>
            </Card>

            <Card className="p-4 border-border/80 bg-card">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground uppercase font-semibold">Available Spots</span>
                <Clock className="w-4 h-4 text-muted-foreground" />
              </div>
              <div className="text-2xl font-black text-emerald-400 mt-1">{availableCount}</div>
              <p className="text-[11px] text-muted-foreground mt-0.5">Open for resident booking</p>
            </Card>

            <Card className="p-4 border-border/80 bg-card">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground uppercase font-semibold">Maintenance</span>
                <Wrench className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-2xl font-black text-amber-400 mt-1">{maintenanceCount}</div>
              <p className="text-[11px] text-muted-foreground mt-0.5">Servicing holds</p>
            </Card>
          </div>

          {/* Bookings Table */}
          <Card className="border-border">
            <CardHeader className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-3 border-b border-border/60">
              <div>
                <CardTitle className="text-base font-bold">
                  Schedule for {currentBranch?.name || selectedHostel || 'Branch'} — {format(date, 'MMMM dd, yyyy')}
                </CardTitle>
                <CardDescription className="text-xs">
                  Monitor active bookings, resident details, or toggle maintenance holds on specific slots.
                </CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Filter by student, room, or slot..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 text-xs h-9 bg-secondary/50"
                />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loading ? (
                <div className="flex justify-center p-12">
                  <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
                </div>
              ) : filteredBookings.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground text-xs space-y-1">
                  <Clock className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                  <p className="font-semibold text-foreground">No bookings recorded for this date.</p>
                  <p>All {config.capacityPerSlot} machines are free across all operating hours.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-border hover:bg-transparent">
                        <TableHead className="text-xs text-muted-foreground">Time Slot</TableHead>
                        <TableHead className="text-xs text-muted-foreground">12-Hour Clock</TableHead>
                        <TableHead className="text-xs text-muted-foreground">Machine #</TableHead>
                        <TableHead className="text-xs text-muted-foreground">Student Name</TableHead>
                        <TableHead className="text-xs text-muted-foreground">Room No</TableHead>
                        <TableHead className="text-xs text-muted-foreground">Phone</TableHead>
                        <TableHead className="text-xs text-muted-foreground">Status</TableHead>
                        <TableHead className="text-xs text-muted-foreground text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredBookings.map((booking) => (
                        <TableRow key={booking._id} className="border-border hover:bg-secondary/30 text-xs">
                          <TableCell className="font-mono font-semibold text-foreground">
                            {booking.timeSlot}
                          </TableCell>
                          <TableCell className="text-muted-foreground font-medium">
                            {formatSlotTo12Hour(booking.timeSlot)}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px]">
                              Machine #{booking.machineNumber || 1}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-semibold text-foreground">
                            {booking.status === 'maintenance' ? (
                              <span className="text-amber-500 font-medium flex items-center gap-1">
                                <Wrench className="w-3 h-3" /> Machine Servicing
                              </span>
                            ) : (
                              booking.student?.name || 'Resident'
                            )}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {booking.student?.roomNo ? `Room ${booking.student.roomNo}` : '-'}
                          </TableCell>
                          <TableCell className="text-muted-foreground font-mono">
                            {booking.student?.phone || '-'}
                          </TableCell>
                          <TableCell>
                            {booking.status === 'booked' ? (
                              <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-semibold rounded-full">
                                Booked
                              </span>
                            ) : booking.status === 'maintenance' ? (
                              <span className="px-2 py-0.5 bg-amber-500/10 text-amber-500 border border-amber-500/30 text-[10px] font-semibold rounded-full">
                                Maintenance
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 bg-muted text-muted-foreground text-[10px] rounded-full capitalize">
                                {booking.status}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {booking.status === 'maintenance' ? (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={blockingSlot === booking.timeSlot}
                                onClick={() => handleToggleMaintenance(booking.timeSlot)}
                                className="text-[11px] h-7 px-2 border-amber-500/40 text-amber-500 hover:bg-amber-500/10"
                              >
                                Unblock
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-destructive hover:text-destructive hover:bg-destructive/10 h-7 px-2 gap-1 text-[11px]"
                                onClick={() => handleCancelBooking(booking._id, booking.student?.name)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: CONFIGURATION */}
        <TabsContent value="config" className="space-y-6 mt-4">
          <Card className="border-border shadow-sm">
            <CardHeader className="border-b border-border/60 pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-purple-400" />
                    Hostel Owner Laundry Configuration
                  </CardTitle>
                  <CardDescription className="text-xs mt-1">
                    Configure operational hours, capacity per slot, machines available, advance booking rules, and cancellation policies for <strong>{currentBranch?.name || selectedHostel}</strong>.
                  </CardDescription>
                </div>
                <Button
                  onClick={handleSaveConfig}
                  disabled={configSaving}
                  className="gap-1.5 h-9 text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{configSaving ? 'Saving...' : 'Save Settings'}</span>
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-6 pt-6">
              {/* Operating Days */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-foreground">
                  Operating Days of the Week
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Select which days residents are permitted to book laundry slots.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {ALL_DAYS.map((day) => {
                    const isSelected = config.operatingDays.includes(day);
                    return (
                      <Button
                        key={day}
                        type="button"
                        size="sm"
                        variant={isSelected ? 'default' : 'outline'}
                        onClick={() => toggleOperatingDay(day)}
                        className={cn(
                          'text-xs font-medium h-8 rounded-lg',
                          isSelected ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                        )}
                      >
                        {day}
                      </Button>
                    );
                  })}
                </div>
              </div>

              {/* Grid: Timings & Capacity */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2">
                {/* Opening Time */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    Opening Time (Daily)
                  </Label>
                  <Input
                    type="time"
                    value={config.openingTime}
                    onChange={(e) => setConfig({ ...config, openingTime: e.target.value })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Earliest available laundry slot (e.g., 06:00).</p>
                </div>

                {/* Closing Time */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    Closing Time (Daily)
                  </Label>
                  <Input
                    type="time"
                    value={config.closingTime}
                    onChange={(e) => setConfig({ ...config, closingTime: e.target.value })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Latest available laundry slot end time (e.g., 22:00).</p>
                </div>

                {/* Slot Duration */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    Slot Duration (Minutes)
                  </Label>
                  <Input
                    type="number"
                    min={15}
                    max={240}
                    step={15}
                    value={config.slotDurationMinutes}
                    onChange={(e) => setConfig({ ...config, slotDurationMinutes: Number(e.target.value) || 60 })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Length of each wash cycle (e.g., 45 or 60 min).</p>
                </div>

                {/* Slot Capacity / Machine Count */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Shirt className="w-3.5 h-3.5 text-purple-400" />
                    Machines / Capacity Per Slot
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={config.capacityPerSlot}
                    onChange={(e) => setConfig({ ...config, capacityPerSlot: Math.max(1, Number(e.target.value) || 1) })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Concurrent wash machines available in this branch.</p>
                </div>

                {/* Max Bookings Per Week */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    Max Bookings / Week (Per Student)
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={14}
                    value={config.maxBookingsPerWeek}
                    onChange={(e) => setConfig({ ...config, maxBookingsPerWeek: Math.max(1, Number(e.target.value) || 1) })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Fair-usage limit per resident per calendar week.</p>
                </div>

                {/* Advance Booking Window */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <CalendarIcon className="w-3.5 h-3.5 text-primary" />
                    Advance Booking Window (Days)
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    value={config.advanceBookingDays}
                    onChange={(e) => setConfig({ ...config, advanceBookingDays: Math.max(1, Number(e.target.value) || 7) })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">How many days ahead residents can reserve slots.</p>
                </div>

                {/* Cancellation Cutoff Hours */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                    Cancellation Cutoff (Hours)
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    max={48}
                    value={config.cancellationCutoffHours}
                    onChange={(e) => setConfig({ ...config, cancellationCutoffHours: Math.max(0, Number(e.target.value) || 0) })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[11px] text-muted-foreground">Hours before slot start after which cancellation is locked.</p>
                </div>
              </div>

              {/* Action */}
              <div className="pt-4 border-t border-border flex justify-end">
                <Button
                  onClick={handleSaveConfig}
                  disabled={configSaving}
                  className="gap-2 font-semibold text-xs h-10 px-6 shadow-md"
                >
                  <Save className="w-4 h-4" />
                  <span>{configSaving ? 'Saving Changes...' : 'Save Laundry Settings'}</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
