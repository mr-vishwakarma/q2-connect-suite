import { HostelType } from './common.types';

export interface LaundrySlot {
  _id: string;
  id?: string;
  userId?: string;
  studentId?: string;
  hostel: HostelType;
  date: string;
  timeSlot: string;
  machineNumber: number;
  status: 'booked' | 'completed' | 'cancelled' | 'maintenance';
  notes?: string;
  createdAt: string;
  student?: {
    _id?: string;
    name: string;
    username?: string;
    roomNo?: string;
    phone?: string;
    email?: string;
  };
}
