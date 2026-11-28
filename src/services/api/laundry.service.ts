import { api } from '@/lib/api';
import { ApiResponse, LaundrySlot } from '@/types';

export interface LaundryConfig {
  operatingDays: string[];
  openingTime: string;
  closingTime: string;
  slotDurationMinutes: number;
  capacityPerSlot: number;
  maxBookingsPerWeek: number;
  advanceBookingDays: number;
  cancellationCutoffHours: number;
  closedDates: string[];
  isActive: boolean;
}

export const laundryService = {
  async getLaundrySlots(params?: { hostel?: string; date?: string }): Promise<ApiResponse<{
    totalMachines: number;
    capacityPerSlot?: number;
    operatingHours: string[];
    hostel: string;
    isServiceOpen?: boolean;
    closureReason?: string | null;
    config?: LaundryConfig;
    bookings: LaundrySlot[];
    slotsStatus?: Array<{
      timeSlot: string;
      capacity: number;
      bookedCount: number;
      availableCapacity: number;
      isMaintenance: boolean;
      isFull: boolean;
      isClosed: boolean;
      bookings: LaundrySlot[];
    }>;
  }>> {
    const queryParams = {
      ...params,
      date: params?.date || new Date().toISOString().split('T')[0],
    };
    const res = await api.get('/laundry/slots', { params: queryParams });
    return res.data;
  },

  async getMyBookings(): Promise<ApiResponse<LaundrySlot[]>> {
    const res = await api.get('/laundry/my-bookings');
    return res.data;
  },

  async bookLaundrySlot(payload: { date: string; timeSlot: string; machineNumber?: number; notes?: string; hostel?: string }): Promise<ApiResponse<LaundrySlot>> {
    const res = await api.post('/laundry/book', payload);
    return res.data;
  },

  async cancelLaundrySlot(id: string): Promise<ApiResponse<void>> {
    const res = await api.delete(`/laundry/cancel/${id}`);
    return res.data;
  },

  async toggleMaintenanceBlock(payload: { date: string; timeSlot: string; hostel?: string; notes?: string }): Promise<ApiResponse<LaundrySlot>> {
    const res = await api.post('/laundry/admin/block', payload);
    return res.data;
  },

  async getLaundryConfig(hostel?: string): Promise<ApiResponse<{
    hostel: string;
    hostelName: string;
    hostelId: string | null;
    config: LaundryConfig;
    generatedSlots: string[];
  }>> {
    const res = await api.get('/laundry/config', { params: { hostel } });
    return res.data;
  },

  async updateLaundryConfig(payload: Partial<LaundryConfig> & { hostel?: string }): Promise<ApiResponse<LaundryConfig>> {
    const res = await api.put('/laundry/config', payload);
    return res.data;
  },
};
