import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  User,
  Calendar,
  FileText,
  CreditCard,
  Check,
  Phone,
  Mail,
  Info,
  Building2,
  Shield,
  MapPin,
} from 'lucide-react';
import { FeeReceiptSnapshot } from '@/types/receipt';
import { cn } from '@/lib/utils';

export interface HostelFeeReceiptViewProps {
  receipt: FeeReceiptSnapshot;
}

function getOfficialHostelName(branding?: FeeReceiptSnapshot['branding']): string {
  const org = String(branding?.organizationName || '').trim();
  const hostel = String(branding?.hostelName || '').trim();
  const branch = String(branding?.branchName || '').trim();
  if (org && org.toLowerCase() !== 'hosteliq') return org;
  if (hostel && hostel.toLowerCase() !== 'hosteliq') return hostel;
  return branch || 'Hostel';
}

export const HostelFeeReceiptView: React.FC<HostelFeeReceiptViewProps> = ({ receipt }) => {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [receipt?.branding?.logo]);

  useEffect(() => {
    let isMounted = true;
    if (receipt?.verificationUrl) {
      QRCode.toDataURL(receipt.verificationUrl, {
        margin: 1,
        width: 140,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      })
        .then((url) => {
          if (isMounted) setQrCodeUrl(url);
        })
        .catch((err) => {
          console.error('Failed to generate receipt QR code:', err);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [receipt?.verificationUrl]);

  if (!receipt) return null;

  const {
    branding,
    student,
    billing,
    lineItems = [],
    financials,
    paymentDetails,
  } = receipt;

  const isDeposit = receipt.receiptType === 'SECURITY_DEPOSIT';
  const isPaid = receipt.status === 'PAID';
  const officialName = getOfficialHostelName(branding);
  const distinctBranch =
    branding?.branchName &&
    branding.branchName.trim().toLowerCase() !== officialName.trim().toLowerCase()
      ? branding.branchName.trim()
      : '';
  const showLogo = Boolean(branding?.logo && !logoFailed);

  const initials = officialName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="receipt-wrapper w-full font-sans text-slate-800 antialiased print:m-0 print:p-0">
      <div
        id="authoritative-fee-receipt-view"
        className="receipt-container relative mx-auto w-full max-w-[760px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-8 shadow-sm print:max-w-none print:rounded-none print:border-none print:p-0 print:shadow-none"
      >
        <div className="relative z-10 space-y-5 sm:space-y-6">
          {/* Top Header: Hostel Primary Identity */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5 border-b border-slate-200 pb-5">
            {/* Left: Hostel Logo, Exact Official Registered Name, Address & Public Contact */}
            <div className="space-y-3 min-w-0 flex-1">
              <div className="flex items-start gap-3.5">
                {showLogo ? (
                  <div className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-xl border border-slate-200 bg-white p-1 flex items-center justify-center overflow-hidden">
                    <img
                      src={branding.logo}
                      alt={`${officialName} logo`}
                      crossOrigin="anonymous"
                      onError={() => setLogoFailed(true)}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ) : (
                  <div
                    aria-label={`${officialName} monogram`}
                    className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-900 text-white font-bold text-lg tracking-wide"
                  >
                    {initials || <Building2 className="h-7 w-7" />}
                  </div>
                )}

                <div className="min-w-0 pt-0.5">
                  <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 leading-tight break-words">
                    {officialName}
                  </h1>
                  {distinctBranch && (
                    <p className="mt-0.5 text-xs font-semibold text-slate-700 break-words">
                      {distinctBranch}
                    </p>
                  )}
                  {branding?.tagline && (
                    <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                      {branding.tagline}
                    </p>
                  )}
                </div>
              </div>

              {(branding?.address || branding?.phone || branding?.email) && (
                <div className="space-y-1 text-xs text-slate-600 pl-0.5">
                  {branding.address && (
                    <p className="flex items-start gap-1.5 max-w-[340px] leading-relaxed text-slate-500">
                      <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span>{branding.address}</span>
                    </p>
                  )}
                  {branding.phone && (
                    <p className="flex items-center gap-1.5 text-slate-600">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="tabular-nums">{branding.phone}</span>
                    </p>
                  )}
                  {branding.email && (
                    <p className="flex items-center gap-1.5 text-slate-600 break-all">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span>{branding.email}</span>
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Right: Document Title, Receipt # & Status */}
            <div className="flex flex-col sm:items-end space-y-2.5 sm:min-w-[220px] shrink-0">
              <div
                className={cn(
                  'w-full sm:w-auto rounded-xl border px-4 py-2.5 text-center sm:text-right',
                  isDeposit
                    ? 'border-emerald-200 bg-emerald-50'
                    : 'border-slate-200 bg-slate-50'
                )}
              >
                <div
                  className={cn(
                    'text-[11px] font-extrabold uppercase tracking-[0.14em]',
                    isDeposit ? 'text-emerald-800' : 'text-slate-800'
                  )}
                >
                  {isDeposit ? 'SECURITY DEPOSIT RECEIPT' : 'FEE PAYMENT RECEIPT'}
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold text-slate-700 break-all">
                  # {receipt.receiptNo}
                </div>
              </div>

              <div
                className={cn(
                  'w-full rounded-xl border px-3.5 py-2 flex items-center gap-2',
                  isPaid
                    ? 'border-emerald-200 bg-emerald-50/80'
                    : 'border-amber-200 bg-amber-50/80'
                )}
              >
                <div
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white',
                    isPaid ? 'bg-emerald-600' : 'bg-amber-600'
                  )}
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </div>
                <div className="min-w-0">
                  <div
                    className={cn(
                      'text-xs font-extrabold tracking-wide',
                      isPaid ? 'text-emerald-900' : 'text-amber-900'
                    )}
                  >
                    {isPaid ? 'PAID' : 'PARTIALLY PAID'}
                  </div>
                  <div
                    className={cn(
                      'text-[10px] font-medium leading-tight',
                      isPaid ? 'text-emerald-700' : 'text-amber-700'
                    )}
                  >
                    {receipt.confirmationMessage}
                  </div>
                </div>
              </div>

              <div className="w-full text-xs space-y-1 pt-0.5">
                <div className="grid grid-cols-[90px_1fr] text-[11px] gap-2">
                  <span className="text-slate-500">Issue Date</span>
                  <span className="font-semibold text-slate-800 text-right">: {receipt.receiptDate}</span>
                </div>
                <div className="grid grid-cols-[90px_1fr] text-[11px] gap-2">
                  <span className="text-slate-500">Payment Date</span>
                  <span className="font-semibold text-slate-800 text-right">: {receipt.paymentDate}</span>
                </div>
                <div className="grid grid-cols-[90px_1fr] text-[11px] gap-2">
                  <span className="text-slate-500">{isDeposit ? 'Reference' : 'Invoice No.'}</span>
                  <span className="font-mono font-semibold text-slate-800 text-right break-all">
                    : {receipt.invoiceNo}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Student & Billing Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800 pb-1.5 border-b border-slate-200/70">
                <User className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-wider">Student Details</span>
              </div>
              <div className="space-y-1.5">
                <div className="grid grid-cols-[100px_1fr] gap-1">
                  <span className="text-slate-500">Name</span>
                  <span className="font-bold text-slate-900 break-words">: {student?.name}</span>
                </div>
                <div className="grid grid-cols-[100px_1fr] gap-1">
                  <span className="text-slate-500">Student ID</span>
                  <span className="font-mono font-semibold text-slate-800 break-all">
                    : {student?.studentId}
                  </span>
                </div>
                {student?.course && (
                  <div className="grid grid-cols-[100px_1fr] gap-1">
                    <span className="text-slate-500">Course</span>
                    <span className="font-medium text-slate-800 break-words">: {student.course}</span>
                  </div>
                )}
                {student?.yearSemester && (
                  <div className="grid grid-cols-[100px_1fr] gap-1">
                    <span className="text-slate-500">Year / Sem</span>
                    <span className="font-medium text-slate-800">: {student.yearSemester}</span>
                  </div>
                )}
                <div className="grid grid-cols-[100px_1fr] gap-1">
                  <span className="text-slate-500">Room No.</span>
                  <span className="font-bold text-slate-900">: {student?.roomNo || 'N/A'}</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800 pb-1.5 border-b border-slate-200/70">
                <Calendar className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-wider">
                  {isDeposit ? 'Deposit Period' : 'Billing Period'}
                </span>
              </div>
              <div className="space-y-1.5">
                <div className="grid grid-cols-[100px_1fr] gap-1">
                  <span className="text-slate-500">{isDeposit ? 'Category' : 'Month'}</span>
                  <span className="font-bold text-slate-900">: {billing?.month}</span>
                </div>
                <div className="grid grid-cols-[100px_1fr] gap-1">
                  <span className="text-slate-500">Due Date</span>
                  <span className="font-medium text-slate-800">: {billing?.dueDate}</span>
                </div>
                <div className="grid grid-cols-[100px_1fr] gap-1">
                  <span className="text-slate-500">Paid On</span>
                  <span className="font-medium text-slate-800">: {billing?.paymentDate}</span>
                </div>
                <div className="grid grid-cols-[100px_1fr] gap-1">
                  <span className="text-slate-500">Period</span>
                  <span className="font-medium text-slate-800">: {billing?.billingPeriod}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Financial Breakdown */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800 uppercase tracking-wider">
              <FileText className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <span>{isDeposit ? 'Deposit Breakdown' : 'Fee Breakdown'}</span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100/80 text-[11px] font-bold text-slate-700">
                    <th className="py-2.5 px-3 sm:px-4 w-10 text-center">#</th>
                    <th className="py-2.5 px-3 sm:px-4">Particulars</th>
                    <th className="py-2.5 px-3 sm:px-4 text-right whitespace-nowrap">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {lineItems.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-3 sm:px-4 text-center text-slate-400">
                        {item.index || idx + 1}
                      </td>
                      <td className="py-2.5 px-3 sm:px-4 font-medium text-slate-800">
                        {item.particulars}
                      </td>
                      <td className="py-2.5 px-3 sm:px-4 text-right font-mono font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                        {item.isDeduction ? '- ' : ''}
                        {Number(item.amount).toLocaleString('en-IN', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className={cn('border-t-2', isDeposit ? 'border-emerald-200 bg-emerald-50' : 'border-slate-300 bg-slate-100')}>
                    <td
                      colSpan={2}
                      className="py-3 px-3 sm:px-4 text-left font-extrabold text-xs text-slate-900 uppercase tracking-wide"
                    >
                      {isDeposit ? 'Total Deposit Received' : 'Total Amount Paid'}
                    </td>
                    <td className="py-3 px-3 sm:px-4 text-right font-extrabold text-sm sm:text-base font-mono text-slate-900 whitespace-nowrap tabular-nums">
                      ₹{' '}
                      {Number(financials?.amountPaid || 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {financials && financials.remainingBalance > 0 && (
              <div className="flex justify-between items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
                <span>Remaining Balance Due</span>
                <span className="font-mono font-bold whitespace-nowrap tabular-nums">
                  ₹ {Number(financials.remainingBalance).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>

          {/* Payment Details & QR Verification */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3.5 items-stretch">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs space-y-2">
              <div className="flex items-center gap-1.5 font-bold text-slate-800 pb-1.5 border-b border-slate-200/70">
                <CreditCard className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-wider">Payment Details</span>
              </div>
              <div className="space-y-1.5">
                <div className="grid grid-cols-[125px_1fr] gap-1">
                  <span className="text-slate-500">Method</span>
                  <span className="font-bold text-slate-900">: {paymentDetails?.method}</span>
                </div>
                <div className="grid grid-cols-[125px_1fr] gap-1">
                  <span className="text-slate-500">Transaction / Ref</span>
                  <span className="font-mono font-semibold text-slate-800 break-all">
                    : {paymentDetails?.transactionId}
                  </span>
                </div>
                <div className="grid grid-cols-[125px_1fr] gap-1">
                  <span className="text-slate-500">Paid Amount</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    : ₹ {Number(paymentDetails?.paidAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="grid grid-cols-[125px_1fr] gap-1">
                  <span className="text-slate-500">Status</span>
                  <span className={cn('font-bold', isPaid ? 'text-emerald-700' : 'text-amber-700')}>
                    : {paymentDetails?.paymentStatus}
                  </span>
                </div>
                {paymentDetails?.receivedBy && (
                  <div className="grid grid-cols-[125px_1fr] gap-1">
                    <span className="text-slate-500">Authorized By</span>
                    <span className="font-medium text-slate-800">: {paymentDetails.receivedBy}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-3 text-center">
              {qrCodeUrl ? (
                <img
                  src={qrCodeUrl}
                  alt="Scan to verify receipt"
                  className="h-24 w-24 object-contain"
                />
              ) : (
                <div className="h-24 w-24 bg-slate-100 rounded animate-pulse" />
              )}
              <div className="mt-1.5 text-[9.5px] font-medium text-slate-500 leading-tight">
                Scan to verify authenticity
              </div>
            </div>
          </div>

          {/* Separate Security Deposit Summary (only on monthly fee receipts) */}
          {!isDeposit && receipt.securityDepositSummary && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-teal-100">
                <div className="flex items-center gap-1.5 font-bold text-teal-900">
                  <Shield className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                  <span className="uppercase tracking-wide text-[10.5px]">
                    Security Deposit (Separate Refundable Liability)
                  </span>
                </div>
                <span
                  className={cn(
                    'px-2 py-0.5 rounded text-[10px] font-bold uppercase',
                    receipt.securityDepositSummary.status === 'collected'
                      ? 'bg-emerald-100 text-emerald-800'
                      : receipt.securityDepositSummary.status === 'partially_paid'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                  )}
                >
                  {receipt.securityDepositSummary.status === 'collected'
                    ? 'Settled'
                    : receipt.securityDepositSummary.status === 'partially_paid'
                      ? 'Partial'
                      : 'Pending'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500 block">Deposit Paid</span>
                  <span className="font-bold text-slate-900 font-mono tabular-nums">
                    ₹ {Number(receipt.securityDepositSummary.depositAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                {receipt.securityDepositSummary.balanceDue !== undefined &&
                  receipt.securityDepositSummary.balanceDue > 0 && (
                    <div>
                      <span className="text-slate-500 block">Remaining Due</span>
                      <span className="font-bold text-amber-700 font-mono tabular-nums">
                        ₹ {Number(receipt.securityDepositSummary.balanceDue).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                {receipt.securityDepositSummary.depositReceiptNo && (
                  <div>
                    <span className="text-slate-500 block">Deposit Receipt Ref</span>
                    <span className="font-mono font-semibold text-teal-800 break-all">
                      #{receipt.securityDepositSummary.depositReceiptNo}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Notes */}
          {receipt.notes && receipt.notes.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 text-xs text-slate-600 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Info className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Notes</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-500 pl-1">
                {receipt.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Footer: Hostel Issuer + Subtle Secondary "Powered by Hosteliq" */}
          <div className="flex flex-col sm:flex-row items-center justify-between border-t border-slate-200 pt-4 gap-2 text-xs">
            <div className="text-center sm:text-left">
              <p className="font-semibold text-slate-800">{officialName}</p>
              <p className="text-[11px] text-slate-500">Official Computer-Generated Receipt</p>
            </div>

            <div className="text-center sm:text-right">
              <p className="text-[10.5px] font-medium text-slate-400 tracking-wide">
                Powered by <span className="font-semibold text-slate-500">Hosteliq</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
