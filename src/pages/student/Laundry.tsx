import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Calendar as CalendarIcon,
  Clock,
  CheckCircle2,
  XCircle,
  Sparkles,
  Sun,
  Sunset,
  Moon,
  AlertCircle,
  Loader2,
  Trash2,
  Zap,
  Shirt,
  Ban,
} from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { format, addDays, isSameDay } from 'date-fns';
import { cn } from '@/lib/utils';
import { toast } from 'react-toastify';
import { api } from '@/lib/api';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { getErrorMessage } from '@/utils/errorHandling';
import { laundryService, LaundryConfig } from '@/services/api/laundry.service';

interface Booking {
  _id: string;
  timeSlot: string;
  machineNumber?: number;
  status: string;
  student?: {
    _id?: string;
    name?: string;
    roomNo?: string;
  };
}

interface SlotStatusItem {
  timeSlot: string;
  capacity: number;
  bookedCount: number;
  availableCapacity: number;
  isMaintenance: boolean;
  isFull: boolean;
  isClosed: boolean;
  bookings: Booking[];
}

interface LaundryData {
  totalMachines: number;
  capacityPerSlot?: number;
  operatingHours: string[];
  hostel?: string;
  isServiceOpen?: boolean;
  closureReason?: string | null;
  config?: LaundryConfig;
  bookings: Booking[];
  slotsStatus?: SlotStatusItem[];
}

type PeriodFilter = 'all' | 'morning' | 'afternoon' | 'evening';

// Helper to convert 24hr slot "06:00-07:00" to friendly 12hr "6:00 AM – 7:00 AM"
function formatSlotTo12Hour(slot: string): { start: string; end: string; full: string } {
  const [start24, end24] = slot.split('-');
  const to12 = (timeStr: string) => {
    const [h, m] = (timeStr || '00:00').split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 || 12;
    return `${hour12}:${m < 10 ? '0' : ''}${m} ${ampm}`;
  };
  const start = to12(start24);
  const end = to12(end24);
  return { start, end, full: `${start} – ${end}` };
}

// Classify slot by time of day
function getSlotPeriod(slot: string): 'morning' | 'afternoon' | 'evening' {
  const hour = parseInt(slot.split(':')[0], 10);
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

export default function Laundry() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = addDays(today, 1);

  const [selectedDate, setSelectedDate] = useState<Date>(today);
  const [data, setData] = useState<LaundryData | null>(null);
  const [myBookings, setMyBookings] = useState<Array<{ _id: string; date: string; timeSlot: string; machineNumber?: number; status: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [bookingInProgress, setBookingInProgress] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');

  const fetchSlots = async (dateToFetch: Date) => {
    try {
      setLoading(true);
      const dateStr = format(dateToFetch, 'yyyy-MM-dd');
      const response = await laundryService.getLaundrySlots({ date: dateStr });
      if (response.success && response.data) {
        setData(response.data as LaundryData);
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to load laundry slots'));
    } finally {
      setLoading(false);
    }
  };

  const fetchMyBookings = async () => {
    try {
      const response = await laundryService.getMyBookings();
      if (response.success && response.data) {
        setMyBookings(response.data);
      }
    } catch (error) {
      console.error('Failed to fetch my bookings', error);
    }
  };

  useEffect(() => {
    fetchSlots(selectedDate);
    fetchMyBookings();
    setSelectedSlot(null);
  }, [selectedDate]);

  const handleBook = async () => {
    if (!selectedSlot) {
      toast.info('Please click a time slot to select it first');
      return;
    }

    try {
      setBookingInProgress(true);
      const dateStr = format(selectedDate, 'yyyy-MM-dd');
      const response = await laundryService.bookLaundrySlot({
        date: dateStr,
        timeSlot: selectedSlot,
      });

      if (response.success) {
        const machineNum = (response.data as { machineNumber?: number } | undefined)?.machineNumber || 1;
        toast.success(`🎉 Washing Machine #${machineNum} booked for ${formatSlotTo12Hour(selectedSlot).full}!`);
        setSelectedSlot(null);
        fetchSlots(selectedDate);
        fetchMyBookings();
      }
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Failed to book slot'));
    } finally {
      setBookingInProgress(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    if (!window.confirm('Are you sure you want to cancel this laundry booking?')) return;
    try {
      const res = await laundryService.cancelLaundrySlot(bookingId);
      if (res.success) {
        toast.success('Booking cancelled successfully');
        fetchSlots(selectedDate);
        fetchMyBookings();
      }
    } catch (err: unknown) {
      toast.error(getErrorMessage(err, 'Failed to cancel booking'));
    }
  };

  // Compute status for a given slot
  const getSlotInfo = (timeSlot: string) => {
    if (data?.slotsStatus) {
      const found = data.slotsStatus.find((s) => s.timeSlot === timeSlot);
      if (found) return found;
    }
    const bookings = (data?.bookings || []).filter((b) => b.timeSlot === timeSlot);
    const isMaintenance = bookings.some((b) => b.status === 'maintenance');
    const bookedCount = bookings.filter((b) => b.status === 'booked').length;
    const capacity = data?.capacityPerSlot || data?.totalMachines || 1;
    const availableCapacity = isMaintenance ? 0 : Math.max(0, capacity - bookedCount);
    return {
      timeSlot,
      capacity,
      bookedCount,
      availableCapacity,
      isMaintenance,
      isFull: availableCapacity <= 0,
      isClosed: data?.isServiceOpen === false,
      bookings,
    };
  };

  // Filter slots according to period tab
  const filteredOperatingHours = (data?.operatingHours || []).filter((slot) => {
    if (periodFilter === 'all') return true;
    return getSlotPeriod(slot) === periodFilter;
  });

  const advanceDays = data?.config?.advanceBookingDays || 7;
  const maxAdvanceDate = addDays(today, advanceDays);

  return (
    <DashboardLayout title="Laundry Queue">
      <div className="space-y-6 max-w-6xl mx-auto pb-10">
        {/* Header with Live Status & Date Selector */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center font-bold">
                <Shirt className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-foreground">Laundry Machine Booking</h1>
                <p className="text-xs text-muted-foreground">
                  Reserve washing machine slots for <strong>{data?.hostel || 'Hostel'}</strong> · {data?.config?.slotDurationMinutes || 60}-minute cycles
                </p>
              </div>
            </div>
          </div>

          {/* Quick Date Tabs & Popover */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              variant={isSameDay(selectedDate, today) ? 'default' : 'outline'}
              onClick={() => setSelectedDate(today)}
              className="text-xs font-semibold h-8 rounded-lg"
            >
              Today ({format(today, 'EEE d')})
            </Button>
            <Button
              size="sm"
              variant={isSameDay(selectedDate, tomorrow) ? 'default' : 'outline'}
              onClick={() => setSelectedDate(tomorrow)}
              className="text-xs font-semibold h-8 rounded-lg"
            >
              Tomorrow ({format(tomorrow, 'EEE d')})
            </Button>

            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={cn(
                    "text-xs font-normal h-8 rounded-lg gap-1.5",
                    !isSameDay(selectedDate, today) && !isSameDay(selectedDate, tomorrow) && "border-primary text-primary"
                  )}
                >
                  <CalendarIcon className="h-3.5 w-3.5" />
                  <span>{format(selectedDate, 'MMM d, yyyy')}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(d) => d && setSelectedDate(d)}
                  disabled={(d) => {
                    const compToday = new Date();
                    compToday.setHours(0, 0, 0, 0);
                    return d < compToday || d > maxAdvanceDate;
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Machine Status Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Card className="bg-card border-border/80 p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-muted-foreground uppercase">Machine Capacity</div>
                <div className="text-sm font-bold text-emerald-400 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  {data?.capacityPerSlot || data?.totalMachines || 1} Machine(s) per slot
                </div>
              </div>
            </div>
            <Badge variant="outline" className="text-[11px] border-emerald-500/30 text-emerald-400">
              {data?.hostel || 'Hostel'}
            </Badge>
          </Card>

          <Card className="bg-card border-border/80 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-muted-foreground uppercase">Cancellation Window</div>
              <div className="text-sm font-bold text-foreground mt-0.5">
                Up to {data?.config?.cancellationCutoffHours ?? 2}h before slot
              </div>
              <p className="text-[10px] text-muted-foreground">Free cancellation window</p>
            </div>
            <Clock className="w-5 h-5 text-primary opacity-80" />
          </Card>

          <Card className="bg-card border-border/80 p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-muted-foreground uppercase">Weekly Limit</div>
              <div className="text-sm font-bold text-foreground mt-0.5">
                {data?.config?.maxBookingsPerWeek ?? 2} Slots / Resident / Week
              </div>
              <p className="text-[10px] text-muted-foreground">Fair sharing for all residents</p>
            </div>
            <Sparkles className="w-5 h-5 text-amber-500 opacity-80" />
          </Card>
        </div>

        {/* Closed Date Alert if not operating */}
        {data && data.isServiceOpen === false && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-center gap-3 text-amber-400 text-xs">
            <Ban className="w-5 h-5 shrink-0" />
            <div>
              <span className="font-bold">Laundry Service Closed: </span>
              {data.closureReason || 'The laundry facility is not operational on this date.'}
            </div>
          </div>
        )}

        {/* Main Grid: Slot Selection & Active Bookings */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 Cols: Slot Selection By Clock/Time */}
          <div className="lg:col-span-2 space-y-4">
            <Card className="bg-card border-border">
              <CardHeader className="pb-3 border-b border-border/60">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                      <Clock className="w-4 h-4 text-primary" />
                      Select Available Wash Slot
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {format(selectedDate, 'EEEE, MMMM dd, yyyy')} · Tap any available slot to select
                    </CardDescription>
                  </div>

                  {/* Period Filter Tabs */}
                  <div className="flex items-center gap-1 bg-secondary/60 p-1 rounded-xl border border-border/60">
                    <button
                      type="button"
                      onClick={() => setPeriodFilter('all')}
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all",
                        periodFilter === 'all'
                          ? "bg-card text-foreground shadow-sm font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriodFilter('morning')}
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all flex items-center gap-1",
                        periodFilter === 'morning'
                          ? "bg-card text-foreground shadow-sm font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Sun className="w-3 h-3 text-amber-400" />
                      <span>Morning</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriodFilter('afternoon')}
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all flex items-center gap-1",
                        periodFilter === 'afternoon'
                          ? "bg-card text-foreground shadow-sm font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Sunset className="w-3 h-3 text-orange-400" />
                      <span>Afternoon</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriodFilter('evening')}
                      className={cn(
                        "px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-all flex items-center gap-1",
                        periodFilter === 'evening'
                          ? "bg-card text-foreground shadow-sm font-bold"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Moon className="w-3 h-3 text-indigo-400" />
                      <span>Evening</span>
                    </button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-4">
                {loading ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    <p className="text-xs text-muted-foreground">Loading available wash slots...</p>
                  </div>
                ) : filteredOperatingHours.length === 0 ? (
                  <div className="py-12 text-center text-xs text-muted-foreground space-y-1">
                    <AlertCircle className="w-6 h-6 mx-auto text-muted-foreground/60" />
                    <p>No operational slots configured for this time period.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {filteredOperatingHours.map((slot) => {
                      const formatted = formatSlotTo12Hour(slot);
                      const info = getSlotInfo(slot);
                      const isSelected = selectedSlot === slot;
                      const isUnavailable = info.isFull || info.isMaintenance || info.isClosed;

                      return (
                        <motion.button
                          key={slot}
                          type="button"
                          whileTap={!isUnavailable ? { scale: 0.97 } : {}}
                          disabled={isUnavailable}
                          onClick={() => setSelectedSlot(slot)}
                          className={cn(
                            "relative p-3 rounded-xl border text-left transition-all flex flex-col justify-between min-h-[90px]",
                            isSelected && "border-primary bg-primary/10 shadow-md ring-2 ring-primary/20",
                            !isSelected && !isUnavailable && "border-border/80 bg-secondary/30 hover:border-primary/50 hover:bg-secondary/60 cursor-pointer",
                            info.isFull && "border-border/40 bg-muted/30 opacity-60 cursor-not-allowed",
                            info.isMaintenance && "border-amber-500/30 bg-amber-500/5 opacity-70 cursor-not-allowed",
                            info.isClosed && "border-red-500/20 bg-red-500/5 opacity-50 cursor-not-allowed"
                          )}
                        >
                          <div className="flex items-center justify-between w-full mb-1">
                            <span className="text-[11px] font-mono text-muted-foreground">
                              {slot}
                            </span>
                            {isSelected ? (
                              <CheckCircle2 className="w-4 h-4 text-primary" />
                            ) : info.isFull ? (
                              <XCircle className="w-3.5 h-3.5 text-muted-foreground" />
                            ) : info.isMaintenance ? (
                              <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                            ) : (
                              <div className="w-2 h-2 rounded-full bg-emerald-500" />
                            )}
                          </div>

                          <div>
                            <div className="font-bold text-xs text-foreground">
                              {formatted.start}
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              until {formatted.end}
                            </div>
                          </div>

                          <div className="mt-1 flex items-center justify-between">
                            {info.isMaintenance ? (
                              <span className="text-[10px] font-semibold text-amber-500 bg-amber-500/10 px-1.5 py-0.5 rounded">
                                Servicing
                              </span>
                            ) : info.isFull ? (
                              <span className="text-[10px] font-semibold text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded">
                                Full
                              </span>
                            ) : isSelected ? (
                              <span className="text-[10px] font-bold text-primary bg-primary/20 px-1.5 py-0.5 rounded">
                                Selected
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-emerald-500 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                                {info.availableCapacity} / {info.capacity} free
                              </span>
                            )}
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>
                )}

                {/* Selected Slot Booking Call-to-Action */}
                <AnimatePresence>
                  {selectedSlot && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="mt-4 p-4 rounded-xl border border-primary/30 bg-primary/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-primary" />
                          Ready to Confirm: <strong>{formatSlotTo12Hour(selectedSlot).full}</strong>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Date: {format(selectedDate, 'EEEE, MMMM dd, yyyy')} · Hosteliq auto-assigns the available wash machine
                        </p>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedSlot(null)}
                          className="text-xs h-8"
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={handleBook}
                          disabled={bookingInProgress}
                          className="text-xs font-bold h-8 px-4 gap-1.5 shadow-md"
                        >
                          {bookingInProgress ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Reserving...</span>
                            </>
                          ) : (
                            <>
                              <Zap className="w-3.5 h-3.5" />
                              <span>Confirm Reservation</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </CardContent>
            </Card>
          </div>

          {/* Right Col: My Active Reservations */}
          <div className="space-y-4">
            <Card className="bg-card border-border">
              <CardHeader className="pb-3 border-b border-border/60">
                <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Shirt className="w-4 h-4 text-primary" />
                  My Laundry Reservations
                </CardTitle>
                <CardDescription className="text-xs">
                  Your upcoming &amp; recent wash cycles
                </CardDescription>
              </CardHeader>
              <CardContent className="p-3">
                {myBookings.length === 0 ? (
                  <div className="text-center py-8 text-xs text-muted-foreground space-y-1">
                    <Clock className="w-6 h-6 mx-auto text-muted-foreground/40 mb-1" />
                    <p className="font-semibold text-foreground">No bookings yet</p>
                    <p>Select a date and click any open slot to reserve your laundry cycle.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {myBookings.map((b) => (
                      <div
                        key={b._id}
                        className="p-3 rounded-xl border border-border/70 bg-secondary/20 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                            <span className="font-mono">{b.date}</span>
                            <span className="text-muted-foreground font-normal">·</span>
                            <span className="text-primary">{formatSlotTo12Hour(b.timeSlot).full}</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                            <span>Machine #{b.machineNumber || 1}</span>
                            <span>·</span>
                            <span className={cn(
                              'font-semibold capitalize',
                              b.status === 'booked' ? 'text-emerald-400' : 'text-muted-foreground'
                            )}>
                              {b.status}
                            </span>
                          </div>
                        </div>

                        {b.status === 'booked' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCancelBooking(b._id)}
                            className="text-destructive hover:bg-destructive/10 h-7 px-2 text-[11px] gap-1"
                            title="Cancel booking"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
