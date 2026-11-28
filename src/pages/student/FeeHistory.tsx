import { InlineSkeletonList } from '@/components/ui/dashboard-skeleton';
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/dashboard/DashboardLayout';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { settingsService } from '@/services/api/settings.service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { IndianRupee, Calendar, Check, AlertCircle, Download, Receipt, Eye, Printer } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { toast } from 'react-toastify';
import { downloadReceipt, printFeeReceipt, downloadSecurityDepositReceipt, printSecurityDepositReceipt, downloadHistoryReceipt, ReceiptData, SecurityDepositReceiptData } from '@/lib/receiptPdf';
import { HostelFeeReceiptModal } from '@/components/receipts/HostelFeeReceiptModal';
import { Shield, FileCheck, Layers } from 'lucide-react';

interface Fee {
  id: string; month: string; amount: number; paid_date: string | null;
  payment_mode: 'cash' | 'upi' | 'bank'; status: 'paid' | 'unpaid' | 'partial';
  late_fee: number; discount: number; paid_amount: number;
  due_date: string | null; receipt_no: string | null;
}

interface Payment {
  id: string; receipt_no: string; amount: number; late_fee: number; discount: number;
  security_deposit: number; payment_mode: 'cash' | 'upi' | 'bank';
  payment_date: string; month: string; admin_name: string | null; notes: string | null;
  receiptUrl: string | null;
}

interface SecurityDepositRecord {
  id: string;
  receipt_no: string | null;
  amount: number;
  paid_amount: number;
  payment_mode: 'cash' | 'upi' | 'bank' | null;
  status: 'pending' | 'collected' | 'held' | 'refunded' | 'forfeited';
  collected_date: string | null;
  admin_name: string | null;
  notes: string | null;
}

interface StudentData {
  id: string; name: string; username: string; room_no: string | null;
  fees: number | null; hostel: string; securityDeposit?: number; studentCode?: string;
}

export default function FeeHistory() {
  const { user, profile, loading: authLoading, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [student, setStudent] = useState<StudentData | null>(null);
  const [fees, setFees] = useState<Fee[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [deposits, setDeposits] = useState<SecurityDepositRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [payingFeeId, setPayingFeeId] = useState<string | null>(null);
  const [settings, setSettings] = useState({ lateFeePerDay: 20, gracePeriodDays: 5 });
  const [previewReceiptNo, setPreviewReceiptNo] = useState<string | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) navigate('/login');
    if (!authLoading && isAdmin) navigate('/admin/dashboard');
  }, [user, authLoading, isAdmin, navigate]);

  const fetchAll = useCallback(async () => {
    try {
      const studentHostel = profile?.hostel || '';
      const [sRes, fRes, pRes, dRes, settingsRes] = await Promise.all([
        api.get('/students/me'),
        api.get('/fees'),
        api.get('/fees/payments'),
        api.get('/fees/deposits').catch(() => ({ data: { success: false, data: [] } })),
        studentHostel
          ? settingsService.getHostelSettings(studentHostel).catch(() => ({ success: false, data: null }))
          : Promise.resolve({ success: false, data: null }),
      ]);

      if (sRes.data?.success) {
        const studentData = sRes.data.data;
        setStudent({
          id: studentData._id,
          name: studentData.name,
          username: studentData.username,
          room_no: studentData.roomNo,
          fees: studentData.fees,
          hostel: studentData.hostel,
          securityDeposit: studentData.securityDeposit,
          studentCode: studentData.studentCode,
        });

        if (studentData.hostel && studentData.hostel !== studentHostel) {
          const freshSettings = await settingsService.getHostelSettings(studentData.hostel).catch(() => ({ success: false, data: null }));
          if (freshSettings.success && freshSettings.data) {
            setSettings({
              lateFeePerDay: freshSettings.data.lateFeePerDay ?? 20,
              gracePeriodDays: freshSettings.data.gracePeriodDays ?? 5,
            });
          }
        } else if (settingsRes.success && settingsRes.data) {
          setSettings({
            lateFeePerDay: settingsRes.data.lateFeePerDay ?? 20,
            gracePeriodDays: settingsRes.data.gracePeriodDays ?? 5,
          });
        }
      } else {
        setStudent(null);
      }

      if (fRes.data?.success) {
        setFees((fRes.data.data as Array<{ _id: string; month: string; amount: number; paidDate: string | null; paymentMode: Fee['payment_mode']; status: Fee['status']; lateFee: number; discount: number; paidAmount: number; dueDate: string | null; receiptNo: string | null }>).map((f) => ({
          id: f._id, month: f.month, amount: f.amount, paid_date: f.paidDate,
          payment_mode: f.paymentMode, status: f.status, late_fee: f.lateFee,
          discount: f.discount, paid_amount: f.paidAmount, due_date: f.dueDate,
          receipt_no: f.receiptNo
        })));
      }

      if (pRes.data?.success) {
        setPayments((pRes.data.data as Array<{ _id: string; receiptNo: string; amount: number; lateFee: number; discount: number; securityDeposit: number; paymentMode: Payment['payment_mode']; paymentDate: string; month: string; adminName: string | null; notes: string | null; receiptUrl?: string | null }>).map((p) => ({
          id: p._id, receipt_no: p.receiptNo, amount: p.amount, late_fee: p.lateFee,
          discount: p.discount, security_deposit: p.securityDeposit, payment_mode: p.paymentMode,
          payment_date: p.paymentDate, month: p.month, admin_name: p.adminName, notes: p.notes,
          receiptUrl: p.receiptUrl || null
        })));
      }

      if (dRes.data?.success && Array.isArray(dRes.data.data)) {
        setDeposits((dRes.data.data as Array<{ _id: string; receiptNo?: string; amount?: number; paidAmount?: number; paymentMode?: SecurityDepositRecord['payment_mode']; status?: SecurityDepositRecord['status']; collectedDate?: string; adminName?: string; notes?: string }>).map((d) => ({
          id: d._id,
          receipt_no: d.receiptNo || null,
          amount: Number(d.amount) || 0,
          paid_amount: Number(d.paidAmount) || 0,
          payment_mode: d.paymentMode || 'cash',
          status: d.status || 'pending',
          collected_date: d.collectedDate || null,
          admin_name: d.adminName || null,
          notes: d.notes || null,
        })));
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [profile?.hostel]);

  useEffect(() => { if (user) fetchAll(); }, [user, fetchAll]);

  // Distinct Financial Accounting Totals
  const totalHostelFeesBilled = fees.reduce((s, f) => s + Number(f.amount) + Number(f.late_fee || 0) - Number(f.discount || 0), 0);
  const hostelFeesPaid = payments.reduce((s, p) => s + Number(p.amount), 0);
  const hostelFeesOutstanding = fees.reduce((s, f) => s + Math.max(0, Number(f.amount) + Number(f.late_fee || 0) - Number(f.discount || 0) - Number(f.paid_amount || 0)), 0);

  const depositRecord = deposits[0];
  const securityDepositRequired = depositRecord?.amount || student?.securityDeposit || 5000;
  const directDepositPaid = deposits.reduce((s, d) => s + (d.status === 'collected' ? (d.paid_amount || d.amount) : (d.paid_amount || 0)), 0);
  const inlineDepositPaid = payments.reduce((s, p) => s + Number(p.security_deposit || 0), 0);
  const securityDepositPaid = Math.max(directDepositPaid, inlineDepositPaid);
  const securityDepositBalance = Math.max(0, securityDepositRequired - securityDepositPaid);

  const overallAmountCollected = hostelFeesPaid + securityDepositPaid;
  const lastPayment = payments[0];

  const downloadFor = async (p: Payment) => {
    if (p.receiptUrl) {
      window.open(p.receiptUrl, '_blank');
      return;
    }
    
    if (!student) return;
    const d: ReceiptData = {
      receipt_no: p.receipt_no, payment_date: p.payment_date,
      student_name: student.name, username: student.username, room_no: student.room_no,
      hostel: student.hostel, month: p.month, monthly_fee: p.amount,
      late_fee: p.late_fee, discount: p.discount, security_deposit: p.security_deposit,
      amount_paid: Number(p.amount) + Number(p.security_deposit),
      payment_mode: p.payment_mode, admin_name: p.admin_name, notes: p.notes,
    };
    await downloadReceipt(d);
  };

  const printFor = async (p: Payment) => {
    if (!student) return;
    const d: ReceiptData = {
      receipt_no: p.receipt_no, payment_date: p.payment_date,
      student_name: student.name, username: student.username, room_no: student.room_no,
      hostel: student.hostel, month: p.month, monthly_fee: p.amount,
      late_fee: p.late_fee, discount: p.discount, security_deposit: p.security_deposit,
      amount_paid: Number(p.amount) + Number(p.security_deposit),
      payment_mode: p.payment_mode, admin_name: p.admin_name, notes: p.notes,
    };
    await printFeeReceipt(d);
  };

  const downloadDepositFor = async (d: SecurityDepositRecord) => {
    if (!student) return;
    const rec: SecurityDepositReceiptData = {
      receipt_no: d.receipt_no || `SD-${student.username}`,
      payment_date: d.collected_date || new Date().toISOString(),
      student_name: student.name,
      username: student.username,
      student_code: student.studentCode,
      room_no: student.room_no,
      hostel: student.hostel,
      deposit_amount: d.paid_amount || d.amount,
      total_required: d.amount,
      previously_paid: 0,
      remaining_balance: Math.max(0, d.amount - (d.paid_amount || d.amount)),
      payment_mode: (d.payment_mode || 'cash').toUpperCase(),
      admin_name: d.admin_name,
      notes: d.notes,
    };
    await downloadSecurityDepositReceipt(rec);
  };

  const printDepositFor = async (d: SecurityDepositRecord) => {
    if (!student) return;
    const rec: SecurityDepositReceiptData = {
      receipt_no: d.receipt_no || `SD-${student.username}`,
      payment_date: d.collected_date || new Date().toISOString(),
      student_name: student.name,
      username: student.username,
      student_code: student.studentCode,
      room_no: student.room_no,
      hostel: student.hostel,
      deposit_amount: d.paid_amount || d.amount,
      total_required: d.amount,
      previously_paid: 0,
      remaining_balance: Math.max(0, d.amount - (d.paid_amount || d.amount)),
      payment_mode: (d.payment_mode || 'cash').toUpperCase(),
      admin_name: d.admin_name,
      notes: d.notes,
    };
    await printSecurityDepositReceipt(rec);
  };

  const handleDownloadCombinedStatement = async () => {
    if (!student) return;
    try {
      toast.info('Generating official payment history statement...');
      const historyData = {
        student_name: student.name,
        username: student.username,
        room_no: student.room_no,
        hostel: student.hostel,
        payments: payments.map((p) => ({
          payment_date: p.payment_date,
          month: p.month,
          amount: Number(p.amount) + Number(p.security_deposit || 0),
          payment_mode: p.payment_mode,
          receipt_no: p.receipt_no,
        })),
      };
      await downloadHistoryReceipt(historyData);
      toast.success('Official financial statement downloaded');
    } catch (err) {
      console.error(err);
      toast.error('Failed to download combined statement');
    }
  };

  if (authLoading || loading) {
    return (
      <DashboardLayout title="My Fees" isAdmin={false}>
        <div className="py-8"><InlineSkeletonList rows={5} /></div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="My Fees" isAdmin={false}>
      <div className="space-y-6 animate-fade-in">
        {/* Header Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border p-4 rounded-xl shadow-xs">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              Resident Financial Overview
            </h2>
            <p className="text-xs text-muted-foreground">
              Authoritative statement distinguishing operating rent from refundable liability deposits.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleDownloadCombinedStatement}
            className="gap-2 text-xs h-9 border-primary/30 hover:bg-primary/10 text-primary"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Combined Statement</span>
          </Button>
        </div>

        {/* Section 1: Hostel Rent & Operating Fees */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground uppercase tracking-wider">
            <IndianRupee className="w-3.5 h-3.5 text-primary" />
            <span>1. Monthly Hostel Fees (Operating Account)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card className="bg-card border-border">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-primary/10">
                    <FileText className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Total Invoiced Fees</p>
                    <p className="text-xl font-bold text-foreground">₹{totalHostelFeesBilled.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-emerald-500/10">
                    <Check className="w-5 h-5 text-emerald-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Hostel Fees Paid</p>
                    <p className="text-xl font-bold text-emerald-600">₹{hostelFeesPaid.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-border">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-destructive/10">
                    <AlertCircle className="w-5 h-5 text-destructive" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Hostel Fees Outstanding</p>
                    <p className="text-xl font-bold text-destructive">₹{hostelFeesOutstanding.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Section 2: Security Deposit (Refundable Liability) */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground uppercase tracking-wider">
            <Shield className="w-3.5 h-3.5 text-teal-500" />
            <span>2. One-Time Security Deposit (Refundable Liability Account)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Card className="bg-card border-teal-500/20 bg-teal-500/5">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-teal-500/10">
                    <Shield className="w-5 h-5 text-teal-600" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Deposit Required</p>
                    <p className="text-xl font-bold text-foreground">₹{securityDepositRequired.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-teal-500/20 bg-teal-500/5">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-emerald-500/10">
                    <Check className="w-5 h-5 text-emerald-600" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Security Deposit Paid</p>
                    <p className="text-xl font-bold text-emerald-600">₹{securityDepositPaid.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-card border-teal-500/20 bg-teal-500/5">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-xl bg-amber-500/10">
                    <Clock className="w-5 h-5 text-amber-500" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Deposit Remaining Balance</p>
                    <p className="text-xl font-bold text-amber-600">₹{securityDepositBalance.toLocaleString('en-IN')}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Section 3: Overall Total Collected Banner */}
        <div className="bg-secondary/40 border border-border/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <span className="font-semibold text-foreground text-sm">Overall Amount Collected to Date:</span>
            <div className="text-muted-foreground">
              Comprises <strong className="text-foreground">₹{hostelFeesPaid.toLocaleString('en-IN')}</strong> in monthly fees and <strong className="text-foreground">₹{securityDepositPaid.toLocaleString('en-IN')}</strong> in refundable deposits.
            </div>
          </div>
          <div className="text-right">
            <span className="text-xs text-muted-foreground block">Verified Total</span>
            <span className="text-xl font-black font-mono text-purple-700 dark:text-purple-400">
              ₹{overallAmountCollected.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Monthly Fee Invoices Table */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <IndianRupee className="w-5 h-5 text-primary" />
              Monthly Fee Invoices & Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            {fees.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No fee records yet</div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Month</TableHead>
                      <TableHead>Base Fee</TableHead>
                      <TableHead>Late Surcharge</TableHead>
                      <TableHead>Discount</TableHead>
                      <TableHead>Amount Paid</TableHead>
                      <TableHead>Due Balance</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {fees.map((f) => {
                      const bal = Math.max(0, f.amount + (f.late_fee || 0) - (f.discount || 0) - (f.paid_amount || 0));
                      return (
                        <TableRow key={f.id}>
                          <TableCell className="text-foreground font-medium">{f.month}</TableCell>
                          <TableCell className="text-foreground">₹{f.amount.toLocaleString('en-IN')}</TableCell>
                          <TableCell className="text-foreground">₹{(f.late_fee || 0).toLocaleString('en-IN')}</TableCell>
                          <TableCell className="text-foreground">₹{(f.discount || 0).toLocaleString('en-IN')}</TableCell>
                          <TableCell className="text-foreground">₹{(f.paid_amount || 0).toLocaleString('en-IN')}</TableCell>
                          <TableCell className="text-foreground font-bold">₹{bal.toLocaleString('en-IN')}</TableCell>
                          <TableCell className="text-foreground text-xs">
                            {f.due_date ? format(parseISO(f.due_date), 'dd MMM yyyy') : '-'}
                          </TableCell>
                          <TableCell>
                            {f.status === 'paid' ? (
                              <Badge className="bg-green-500/20 text-green-500 border-green-500/30">Paid</Badge>
                            ) : f.status === 'partial' ? (
                              <Badge className="bg-amber-500/20 text-amber-500 border-amber-500/30">Partial</Badge>
                            ) : (
                              <Badge variant="destructive">Unpaid</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {f.status !== 'paid' && bal > 0 ? (
                              <Badge variant="outline" className="text-amber-500 border-amber-500/30 bg-amber-500/10 text-xs font-medium">
                                Pending Offline
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground font-medium flex items-center justify-end gap-1">
                                <Check className="w-3.5 h-3.5 text-green-500" /> Settled
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Late Fee Notice */}
        {fees.some((f) => f.status !== 'paid' && f.due_date) && (
          <div className="bg-primary/5 border border-primary/20 rounded-lg p-4 text-sm text-foreground/80 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-primary mb-1">Important Note About Late Fees</p>
              <p>
                You are granted a <strong>{settings.gracePeriodDays}-day grace period</strong> after your fee due date.
                If the fee is not paid by the end of this grace period, a late fee of <strong>₹{settings.lateFeePerDay} per day</strong> will be dynamically applied to your pending balance starting from the following day.
              </p>
            </div>
          </div>
        )}

        {/* Official Fee Receipts Table */}
        <Card className="bg-card border-border">
          <CardHeader>
            <CardTitle className="text-foreground flex items-center gap-2">
              <Receipt className="w-5 h-5 text-purple-600" />
              Monthly Hostel Fee Payment Receipts
            </CardTitle>
          </CardHeader>
          <CardContent>
            {payments.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No payments recorded yet</div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Payment Date</TableHead>
                      <TableHead>Receipt No</TableHead>
                      <TableHead>Fee Month</TableHead>
                      <TableHead>Amount Paid</TableHead>
                      <TableHead>Payment Mode</TableHead>
                      <TableHead className="text-right">Receipt Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-foreground">{format(parseISO(p.payment_date), 'dd MMM yyyy')}</TableCell>
                        <TableCell className="text-foreground font-mono text-xs font-semibold">{p.receipt_no}</TableCell>
                        <TableCell className="text-foreground">{p.month}</TableCell>
                        <TableCell className="text-foreground font-bold font-mono">₹{Number(p.amount).toLocaleString('en-IN')}</TableCell>
                        <TableCell className="text-foreground uppercase text-xs font-mono">{p.payment_mode}</TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs gap-1 hover:bg-purple-500/10 hover:text-purple-600 hover:border-purple-300"
                              onClick={() => {
                                setPreviewReceiptNo(p.receipt_no);
                                setShowReceiptModal(true);
                              }}
                              title="Preview Official Receipt"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs gap-1"
                              onClick={() => downloadFor(p)}
                              title="Download PDF Receipt"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">PDF</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              onClick={() => printFor(p)}
                              title="Print Receipt"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Security Deposit Ledger & Receipts Table */}
        <Card className="bg-card border-teal-500/20">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-foreground flex items-center gap-2">
                <Shield className="w-5 h-5 text-teal-600" />
                Security Deposit Statements & Receipts
              </CardTitle>
              <Badge variant="outline" className="border-teal-500/30 text-teal-700 bg-teal-500/10 text-xs font-medium">
                Refundable Liability
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {deposits.length === 0 && inlineDepositPaid === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <p>No separate security deposit records recorded.</p>
                <p className="text-xs pt-1">Required refundable deposit: ₹{securityDepositRequired.toLocaleString('en-IN')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Collection Date</TableHead>
                      <TableHead>Deposit Receipt No</TableHead>
                      <TableHead>Required Amount</TableHead>
                      <TableHead>Paid Amount</TableHead>
                      <TableHead>Mode</TableHead>
                      <TableHead>Deposit Status</TableHead>
                      <TableHead className="text-right">Deposit Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {deposits.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="text-foreground">
                          {d.collected_date ? format(parseISO(d.collected_date), 'dd MMM yyyy') : 'Pending'}
                        </TableCell>
                        <TableCell className="text-foreground font-mono text-xs font-semibold">
                          {d.receipt_no || `SD-${student?.username || 'DEP'}`}
                        </TableCell>
                        <TableCell className="text-foreground">₹{d.amount.toLocaleString('en-IN')}</TableCell>
                        <TableCell className="text-foreground font-bold font-mono text-teal-700">
                          ₹{(d.status === 'collected' ? d.amount : d.paid_amount).toLocaleString('en-IN')}
                        </TableCell>
                        <TableCell className="text-foreground uppercase text-xs font-mono">{d.payment_mode || 'CASH'}</TableCell>
                        <TableCell>
                          {d.status === 'collected' ? (
                            <Badge className="bg-emerald-500/20 text-emerald-600 border-emerald-500/30">Fully Settled</Badge>
                          ) : d.status === 'pending' ? (
                            <Badge variant="destructive">Pending</Badge>
                          ) : (
                            <Badge className="bg-amber-500/20 text-amber-600 border-amber-500/30">Partially Paid</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs gap-1 border-teal-300 hover:bg-teal-500/10 text-teal-700"
                              onClick={() => downloadDepositFor(d)}
                              title="Download Security Deposit Receipt"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Deposit PDF</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-teal-700"
                              onClick={() => printDepositFor(d)}
                              title="Print Deposit Receipt"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <HostelFeeReceiptModal
        open={showReceiptModal}
        onOpenChange={setShowReceiptModal}
        receiptNo={previewReceiptNo}
      />
    </DashboardLayout>
  );
}
