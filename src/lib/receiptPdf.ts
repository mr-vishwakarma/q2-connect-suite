import QRCode from 'qrcode';
import { FeeReceiptSnapshot } from '@/types/receipt';

export interface ReceiptData {
  receipt_no: string;
  payment_date: string;
  student_name: string;
  username: string;
  student_code?: string;
  room_no: string | null;
  hostel: string;
  organizationName?: string;
  logo?: string;
  address?: string;
  phone?: string;
  email?: string;
  month: string;
  billing_period?: string;
  monthly_fee: number;
  late_fee: number;
  discount: number;
  security_deposit: number;
  amount_paid: number;
  remaining_fee_balance?: number;
  payment_mode: string;
  admin_name?: string | null;
  notes?: string | null;
  deposit_collected_separately?: number | null;
  deposit_receipt_no?: string | null;
  course?: string;
  yearSemester?: string;
}

export interface FeeReceiptData {
  receipt_no: string;
  payment_date: string;
  student_name: string;
  username: string;
  student_code?: string;
  room_no: string | null;
  hostel: string;
  organizationName?: string;
  logo?: string;
  address?: string;
  phone?: string;
  email?: string;
  month: string;
  billing_period?: string;
  monthly_fee: number;
  late_fee: number;
  discount: number;
  amount_paid: number;
  remaining_fee_balance?: number;
  payment_mode: string;
  admin_name?: string | null;
  notes?: string | null;
  deposit_collected_separately?: number | null;
  deposit_receipt_no?: string | null;
  course?: string;
  yearSemester?: string;
  transactionId?: string;
  bankName?: string;
}

export interface SecurityDepositReceiptData {
  receipt_no: string;
  payment_date: string;
  student_name: string;
  username: string;
  student_code?: string;
  room_no: string | null;
  hostel: string;
  organizationName?: string;
  logo?: string;
  tagline?: string;
  address?: string;
  phone?: string;
  email?: string;
  deposit_amount: number;
  total_required?: number;
  previously_paid?: number;
  remaining_balance?: number;
  payment_mode: string;
  admin_name?: string | null;
  notes?: string | null;
  verificationUrl?: string;
}

export type ReceiptSnapshotInput =
  | FeeReceiptData
  | FeeReceiptSnapshot
  | ReceiptData
  | ({
      receipt_no?: string;
      receiptNo?: string;
      hostel?: string;
      hostel_name?: string;
      hostelName?: string;
      organizationName?: string;
      branchName?: string;
      student_name?: string;
      studentName?: string;
      username?: string;
      student_code?: string;
      studentCode?: string;
      room_no?: string | null;
      roomNo?: string | null;
      month?: string;
      billing_period?: string;
      billingPeriod?: string;
      payment_mode?: string;
      paymentMode?: string;
      payment_date?: string;
      paymentDate?: string;
      amount_paid?: number;
      amount?: number;
      monthly_fee?: number;
      late_fee?: number;
      lateFee?: number;
      discount?: number;
      remaining_fee_balance?: number;
      remainingBalance?: number;
      admin_name?: string | null;
      adminName?: string | null;
      notes?: string | null;
      tagline?: string;
      logo?: string;
      address?: string;
      hostel_address?: string;
      phone?: string;
      hostel_phone?: string;
      email?: string;
      hostel_email?: string;
      course?: string;
      yearSemester?: string;
      transactionId?: string;
      bankName?: string;
    } & Partial<FeeReceiptSnapshot>);

interface JsPdfWithPlugins {
  lastAutoTable?: { finalY: number };
}

interface LoadedLogoAsset {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

function getOfficialHostelName(branding?: FeeReceiptSnapshot['branding'], fallback = 'Hostel'): string {
  const org = String(branding?.organizationName || '').trim();
  const hostel = String(branding?.hostelName || '').trim();
  const branch = String(branding?.branchName || '').trim();
  if (org && org.toLowerCase() !== 'hosteliq') return org;
  if (hostel && hostel.toLowerCase() !== 'hosteliq') return hostel;
  return branch || fallback;
}

function isFeeReceiptSnapshot(value: ReceiptSnapshotInput): value is FeeReceiptSnapshot {
  const candidate = value as Partial<FeeReceiptSnapshot>;
  return Boolean(candidate?.branding && candidate?.student && candidate?.billing && candidate?.financials);
}

/**
 * Loads a hostel logo image into a CORS-safe PNG/JPEG data URL while preserving its natural
 * aspect ratio and alpha transparency (and converting WebP / oversized images via canvas so
 * jsPDF always embeds them cleanly). Returns null gracefully if missing or inaccessible.
 */
async function loadLogoForPdf(url?: string | null): Promise<LoadedLogoAsset | null> {
  if (!url || typeof window === 'undefined') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    let rawDataUrl = '';
    if (trimmed.startsWith('data:image/')) {
      rawDataUrl = trimmed;
    } else if (/^https?:\/\//i.test(trimmed)) {
      const response = await fetch(trimmed, { mode: 'cors', credentials: 'omit' });
      if (!response.ok) return null;
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) return null;
      rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('FileReader failed'));
        reader.readAsDataURL(blob);
      });
    } else {
      return null;
    }

    if (!rawDataUrl.startsWith('data:image/')) return null;

    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = rawDataUrl;
    });

    if (!img) {
      if (rawDataUrl.startsWith('data:image/png')) {
        return { dataUrl: rawDataUrl, format: 'PNG', width: 1, height: 1 };
      }
      if (rawDataUrl.startsWith('data:image/jpeg') || rawDataUrl.startsWith('data:image/jpg')) {
        return { dataUrl: rawDataUrl, format: 'JPEG', width: 1, height: 1 };
      }
      return null;
    }

    const natW = img.naturalWidth || 1;
    const natH = img.naturalHeight || 1;

    // Normalize PNG, WebP, GIF, and oversized logos through an off-screen canvas -> transparent PNG
    // so jsPDF reliably embeds transparent logos across all browsers and PDF viewers.
    try {
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(natW * scale));
      canvas.height = Math.max(1, Math.round(natH * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngDataUrl = canvas.toDataURL('image/png');
        if (pngDataUrl.startsWith('data:image/png')) {
          return {
            dataUrl: pngDataUrl,
            format: 'PNG',
            width: canvas.width,
            height: canvas.height,
          };
        }
      }
    } catch {
      // Fallback below if canvas export is unavailable
    }

    const format: 'PNG' | 'JPEG' =
      rawDataUrl.startsWith('data:image/jpeg') || rawDataUrl.startsWith('data:image/jpg')
        ? 'JPEG'
        : 'PNG';
    return { dataUrl: rawDataUrl, format, width: natW, height: natH };
  } catch {
    return null;
  }
}

function fitInsideBox(srcW: number, srcH: number, maxW: number, maxH: number): { w: number; h: number } {
  const safeW = srcW > 0 ? srcW : 1;
  const safeH = srcH > 0 ? srcH : 1;
  const ratio = Math.min(maxW / safeW, maxH / safeH);
  return { w: safeW * ratio, h: safeH * ratio };
}

function normalizeToSnapshot(input: ReceiptSnapshotInput): FeeReceiptSnapshot {
  if (isFeeReceiptSnapshot(input)) {
    return input;
  }

  const raw = input as Record<string, string | number | null | undefined>;
  const receiptNo = String(raw.receipt_no || raw.receiptNo || 'RCPT-001');
  const officialName = String(
    raw.organizationName || raw.hostel_name || raw.hostelName || raw.hostel || raw.branchName || 'Hostel'
  ).trim();
  const branchName = String(raw.branchName || raw.hostel || officialName).trim();
  const studentName = String(raw.student_name || raw.studentName || 'Student');
  const username = String(raw.username || 'resident');
  const studentId = String(raw.student_code || raw.studentCode || username);
  const roomNo = String(raw.room_no || raw.roomNo || 'N/A');
  const month = String(raw.month || 'Current Month');
  const billingPeriod = String(raw.billing_period || raw.billingPeriod || month);
  const paymentMode = String(raw.payment_mode || raw.paymentMode || 'CASH').toUpperCase();
  const paymentDate = String(raw.payment_date || raw.paymentDate || new Date().toISOString());
  const amountPaid = raw.amount_paid !== undefined ? Number(raw.amount_paid) : raw.amount !== undefined ? Number(raw.amount) : 0;
  const monthlyFee = Number(raw.monthly_fee ?? raw.amount ?? amountPaid);
  const lateFee = Number(raw.late_fee ?? raw.lateFee ?? 0);
  const discount = Number(raw.discount ?? 0);
  const remainingBalance = Number(raw.remaining_fee_balance ?? raw.remainingBalance ?? 0);
  const adminName = String(raw.admin_name || raw.adminName || 'Authorized Hostel Representative');
  const notes = raw.notes
    ? [String(raw.notes)]
    : [
        'This is a computer-generated receipt and does not require a physical signature.',
        'For any billing query, please contact the hostel office directly.',
      ];

  const lineItems = [{ index: 1, particulars: 'Monthly Hostel Fee', amount: monthlyFee, isDeduction: false }];
  let idx = 2;
  if (lateFee > 0) {
    lineItems.push({ index: idx++, particulars: 'Late Fee / Surcharge', amount: lateFee, isDeduction: false });
  }
  if (discount > 0) {
    lineItems.push({ index: idx++, particulars: 'Concession / Fee Discount', amount: discount, isDeduction: true });
  }

  const invoiceNo = `INV-${receiptNo.replace(/^RCPT-|^HLQ-/, '')}`;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.hosteliq.in';
  const verificationUrl = `${origin}/verify-receipt?no=${encodeURIComponent(receiptNo)}`;

  return {
    receiptType: 'FEE',
    receiptNo,
    invoiceNo,
    issuedAt: paymentDate,
    receiptDate: new Date(paymentDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    paymentDate: new Date(paymentDate).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
    status: remainingBalance <= 0 ? 'PAID' : 'PARTIALLY PAID',
    confirmationMessage:
      remainingBalance <= 0
        ? 'Payment received successfully.'
        : `Partial payment received. Balance due: Rs. ${remainingBalance.toLocaleString('en-IN')}`,
    isFullSettlement: remainingBalance <= 0,
    branding: {
      organizationName: officialName,
      hostelName: officialName,
      branchName,
      tagline: String(raw.tagline || ''),
      logo: String(raw.logo || ''),
      address: String(raw.address || raw.hostel_address || ''),
      phone: String(raw.phone || raw.hostel_phone || ''),
      email: String(raw.email || raw.hostel_email || ''),
    },
    student: {
      name: studentName,
      studentId,
      username,
      course: String(raw.course || ''),
      yearSemester: String(raw.yearSemester || ''),
      roomNo,
    },
    billing: {
      month,
      dueDate: new Date(paymentDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      paymentDate: new Date(paymentDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      billingPeriod,
      numberOfDays: 'Full Month',
    },
    lineItems,
    financials: {
      subtotal: monthlyFee,
      lateFee,
      discount,
      totalAmount: Math.max(0, monthlyFee + lateFee - discount),
      amountPaid,
      remainingBalance,
    },
    paymentDetails: {
      method: paymentMode,
      transactionId: String(raw.transactionId || receiptNo.slice(-10).toUpperCase()),
      paidAmount: amountPaid,
      paymentStatus: remainingBalance <= 0 ? 'Success' : 'Partial Success',
      bankOrApp: String(
        raw.bankName || (paymentMode === 'UPI' ? 'UPI' : paymentMode === 'CASH' ? 'Cash Counter' : 'Bank Transfer')
      ),
      receivedBy: adminName,
    },
    verificationUrl,
    notes,
  };
}

/**
 * Generates an authoritative, hostel-branded A4 PDF for Fee Payment OR Security Deposit receipts.
 * Preserves natural logo aspect ratio, displays exact official registered hostel name,
 * and shows a subtle "Powered by Hosteliq" footer across Student & Hostel Admin downloads.
 */
export async function generateFeeReceiptPDF(input: ReceiptSnapshotInput) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const snap = normalizeToSnapshot(input);
  const logoAsset = await loadLogoForPdf(snap.branding?.logo);
  const isDeposit = snap.receiptType === 'SECURITY_DEPOSIT';
  const isPaid = snap.status === 'PAID';

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const extDoc = doc as unknown as JsPdfWithPlugins;
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentWidth = W - margin * 2;

  const officialName = getOfficialHostelName(snap.branding);
  const distinctBranch =
    snap.branding?.branchName &&
    snap.branding.branchName.trim().toLowerCase() !== officialName.trim().toLowerCase()
      ? snap.branding.branchName.trim()
      : '';

  // ==========================================
  // 1. Header: Hostel Logo + Official Registered Name
  // ==========================================
  const headerTopY = 38;
  const logoBoxSize = 48;
  let textStartX = margin;

  if (logoAsset) {
    try {
      const fitted = fitInsideBox(logoAsset.width, logoAsset.height, logoBoxSize, logoBoxSize);
      const offsetX = margin + (logoBoxSize - fitted.w) / 2;
      const offsetY = headerTopY + (logoBoxSize - fitted.h) / 2;
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(margin - 2, headerTopY - 2, logoBoxSize + 4, logoBoxSize + 4, 6, 6, 'S');
      doc.addImage(logoAsset.dataUrl, logoAsset.format, offsetX, offsetY, fitted.w, fitted.h, undefined, 'FAST');
      textStartX = margin + logoBoxSize + 14;
    } catch {
      textStartX = margin;
    }
  } else {
    // Clean monogram fallback (never Hosteliq logo or another hostel's logo)
    const initials = officialName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'H';
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, headerTopY, logoBoxSize, logoBoxSize, 8, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(initials, margin + logoBoxSize / 2, headerTopY + 30, { align: 'center' });
    textStartX = margin + logoBoxSize + 14;
  }

  const maxNameWidth = W - margin - 185 - textStartX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  const nameLines = doc.splitTextToSize(officialName, Math.max(150, maxNameWidth));
  doc.text(nameLines, textStartX, headerTopY + 15);
  let leftY = headerTopY + 15 + (nameLines.length - 1) * 18 + 13;

  if (distinctBranch) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text(distinctBranch, textStartX, leftY);
    leftY += 12;
  }

  if (snap.branding?.tagline) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const tagLines = doc.splitTextToSize(snap.branding.tagline.toUpperCase(), Math.max(150, maxNameWidth));
    doc.text(tagLines, textStartX, leftY);
    leftY += tagLines.length * 9 + 2;
  }

  let contactY = Math.max(leftY + 6, headerTopY + logoBoxSize + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  if (snap.branding?.address) {
    const addrLines = doc.splitTextToSize(snap.branding.address, 260);
    doc.text(addrLines, margin, contactY);
    contactY += addrLines.length * 10 + 2;
  }
  if (snap.branding?.phone) {
    doc.text(`Phone: ${snap.branding.phone}`, margin, contactY);
    contactY += 11;
  }
  if (snap.branding?.email) {
    doc.text(`Email: ${snap.branding.email}`, margin, contactY);
    contactY += 11;
  }

  // Right side: Receipt Badge + Status + Meta
  const pillW = 166;
  const pillX = W - margin - pillW;
  if (isDeposit) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
  } else {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
  }
  doc.roundedRect(pillX, headerTopY, pillW, 38, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(isDeposit ? 6 : 30, isDeposit ? 95 : 41, isDeposit ? 70 : 59);
  doc.text(isDeposit ? 'SECURITY DEPOSIT RECEIPT' : 'FEE PAYMENT RECEIPT', pillX + pillW / 2, headerTopY + 14, {
    align: 'center',
  });
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`# ${snap.receiptNo}`, pillX + pillW / 2, headerTopY + 28, { align: 'center' });

  // Status Box
  const statusY = headerTopY + 46;
  if (isPaid) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
  } else {
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
  }
  doc.roundedRect(pillX, statusY, pillW, 24, 5, 5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(isPaid ? 6 : 146, isPaid ? 95 : 64, isPaid ? 70 : 14);
  doc.text(isPaid ? 'STATUS: PAID' : 'STATUS: PARTIALLY PAID', pillX + pillW / 2, statusY + 15.5, {
    align: 'center',
  });

  // Meta rows
  let metaY = statusY + 38;
  doc.setFontSize(7.8);
  const drawMeta = (label: string, value: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, pillX, metaY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 41, 59);
    doc.text(value, W - margin, metaY, { align: 'right' });
    metaY += 12;
  };
  drawMeta('Issue Date:', snap.receiptDate);
  drawMeta(isDeposit ? 'Reference:' : 'Invoice No.:', snap.invoiceNo);

  let y = Math.max(contactY, metaY) + 12;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(1);
  doc.line(margin, y, W - margin, y);
  y += 18;

  // ==========================================
  // 2. Side-by-Side Cards: Student Details & Billing Period
  // ==========================================
  const cardGap = 14;
  const cardW = (contentWidth - cardGap) / 2;
  const studentRows: Array<[string, string]> = [
    ['Name', snap.student.name],
    ['Student ID', snap.student.studentId],
  ];
  if (snap.student.course) studentRows.push(['Course', snap.student.course]);
  if (snap.student.yearSemester) studentRows.push(['Year / Sem', snap.student.yearSemester]);
  studentRows.push(['Room No.', snap.student.roomNo || 'N/A']);

  const billingRows: Array<[string, string]> = [
    [isDeposit ? 'Category' : 'Month', snap.billing.month],
    ['Due Date', snap.billing.dueDate],
    ['Paid On', snap.billing.paymentDate],
    ['Period', snap.billing.billingPeriod],
  ];

  const cardH = Math.max(studentRows.length, billingRows.length) * 14 + 36;

  // Left card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, cardW, cardH, 6, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('STUDENT DETAILS', margin + 12, y + 18);
  let sy = y + 34;
  doc.setFontSize(8);
  for (const [k, v] of studentRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(k, margin + 12, sy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`: ${v}`, margin + 78, sy, { maxWidth: cardW - 90 });
    sy += 14;
  }

  // Right card
  const rx = margin + cardW + cardGap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rx, y, cardW, cardH, 6, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(isDeposit ? 'DEPOSIT PERIOD' : 'BILLING PERIOD', rx + 12, y + 18);
  let by = y + 34;
  doc.setFontSize(8);
  for (const [k, v] of billingRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(k, rx + 12, by);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`: ${v}`, rx + 78, by, { maxWidth: cardW - 90 });
    by += 14;
  }

  y += cardH + 22;

  // ==========================================
  // 3. Itemized Financial Breakdown Table
  // ==========================================
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(isDeposit ? 'DEPOSIT BREAKDOWN' : 'FEE BREAKDOWN', margin, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    head: [['#', 'Particulars', 'Amount (Rs.)']],
    body: snap.lineItems.map((item, idx) => [
      String(item.index || idx + 1),
      item.particulars,
      `${item.isDeduction ? '- ' : ''}${Number(item.amount).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
    ]),
    foot: [
      [
        '',
        isDeposit ? 'TOTAL DEPOSIT RECEIVED' : 'TOTAL AMOUNT PAID',
        `Rs. ${Number(snap.financials.amountPaid || 0).toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`,
      ],
    ],
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 8,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: isDeposit ? [6, 78, 59] : [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: isDeposit ? [236, 253, 245] : [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 36, halign: 'center' },
      2: { cellWidth: 130, halign: 'right' },
    },
    margin: { left: margin, right: margin },
  });

  y = (extDoc.lastAutoTable?.finalY ?? y + 90) + 14;

  if (snap.financials.remainingBalance > 0) {
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.roundedRect(margin, y, contentWidth, 24, 4, 4, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(146, 64, 14);
    doc.text('Remaining Unpaid Balance:', margin + 10, y + 15.5);
    doc.text(
      `Rs. ${Number(snap.financials.remainingBalance).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
      })}`,
      W - margin - 10,
      y + 15.5,
      { align: 'right' }
    );
    y += 34;
  }

  // ==========================================
  // 4. Payment Details & Verification QR Code
  // ==========================================
  const qrBoxSize = 96;
  const payW = contentWidth - qrBoxSize - 14;
  const payH = 104;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, payW, payH, 6, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text('PAYMENT DETAILS', margin + 12, y + 18);

  let py = y + 34;
  doc.setFontSize(8);
  const payRows: Array<[string, string]> = [
    ['Method', snap.paymentDetails.method],
    ['Transaction / Ref', snap.paymentDetails.transactionId],
    ['Paid Amount', `Rs. ${Number(snap.paymentDetails.paidAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
    ['Status', snap.paymentDetails.paymentStatus],
    ['Authorized By', snap.paymentDetails.receivedBy],
  ];
  for (const [k, v] of payRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(k, margin + 12, py);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`: ${v}`, margin + 102, py, { maxWidth: payW - 114 });
    py += 13.5;
  }

  // QR Verification Box
  const qrX = margin + payW + 14;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(qrX, y, qrBoxSize, payH, 6, 6, 'FD');
  try {
    const qrDataUrl = await QRCode.toDataURL(snap.verificationUrl, {
      margin: 1,
      width: 140,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    doc.addImage(qrDataUrl, 'PNG', qrX + 12, y + 8, 72, 72);
  } catch {
    // Graceful skip if QR fails
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Scan to verify receipt', qrX + qrBoxSize / 2, y + 92, { align: 'center' });

  y += payH + 18;

  // Optional Separate Security Deposit Summary (monthly fee receipts only)
  if (!isDeposit && snap.securityDepositSummary) {
    doc.setFillColor(240, 253, 250);
    doc.setDrawColor(153, 246, 228);
    doc.roundedRect(margin, y, contentWidth, 44, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(17, 94, 89);
    doc.text('SECURITY DEPOSIT SUMMARY (SEPARATE REFUNDABLE LIABILITY)', margin + 12, y + 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const depText = `Paid: Rs. ${Number(snap.securityDepositSummary.depositAmount || 0).toLocaleString('en-IN')}` +
      (snap.securityDepositSummary.balanceDue && snap.securityDepositSummary.balanceDue > 0
        ? `   |   Remaining Due: Rs. ${Number(snap.securityDepositSummary.balanceDue).toLocaleString('en-IN')}`
        : '   |   Status: Settled') +
      (snap.securityDepositSummary.depositReceiptNo ? `   |   Ref: #${snap.securityDepositSummary.depositReceiptNo}` : '');
    doc.text(depText, margin + 12, y + 31);
    y += 56;
  }

  // Notes
  if (snap.notes && snap.notes.length > 0 && y < H - 110) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Notes:', margin, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    let ny = y + 17;
    for (const note of snap.notes) {
      const wrapped = doc.splitTextToSize(`• ${note}`, contentWidth);
      doc.text(wrapped, margin, ny);
      ny += wrapped.length * 10;
    }
  }

  // ==========================================
  // 5. Footer: Hostel Primary Identity + Subtle "Powered by Hosteliq"
  // ==========================================
  const footerY = H - 52;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.75);
  doc.line(margin, footerY - 12, W - margin, footerY - 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(officialName, margin, footerY + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Official Computer-Generated Receipt', margin, footerY + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Powered by Hosteliq', W - margin, footerY + 6, { align: 'right' });

  return doc;
}

/**
 * Unified A4 PDF download: ALWAYS uses the logo-embedded vector PDF engine so
 * Student & Hostel Admin on both mobile and desktop receive the identical crisp document.
 */
export async function downloadFeeReceipt(r: ReceiptSnapshotInput) {
  const snap = normalizeToSnapshot(r);
  const sanitizedReceiptNo = (snap.receiptNo || 'Receipt').replace(/[^a-zA-Z0-9_-]/g, '_');
  const doc = await generateFeeReceiptPDF(snap);
  doc.save(`Hostel-Receipt-${sanitizedReceiptNo}.pdf`);
}

function depositToSnapshot(r: SecurityDepositReceiptData): FeeReceiptSnapshot {
  const officialName = String(r.organizationName || r.hostel || 'Hostel').trim();
  const receiptNo = r.receipt_no || 'RCPT-DEP-001';
  const collectedDate = r.payment_date ? new Date(r.payment_date) : new Date();
  const totalRequired = Number(r.total_required ?? r.deposit_amount ?? 0);
  const paidAmount = Number(r.deposit_amount ?? 0);
  const remaining = Math.max(0, Number(r.remaining_balance ?? totalRequired - paidAmount));
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.hosteliq.in';

  return {
    receiptType: 'SECURITY_DEPOSIT',
    receiptNo,
    invoiceNo: `DEP-${receiptNo.replace(/^RCPT-DEP-|^RCPT-|^HLQ-/, '')}`,
    issuedAt: collectedDate.toISOString(),
    receiptDate: collectedDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    paymentDate: collectedDate.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
    status: remaining <= 0 ? 'PAID' : 'PARTIALLY PAID',
    confirmationMessage:
      remaining <= 0
        ? 'Security deposit received and recorded as a refundable liability.'
        : `Partial security deposit received. Remaining due: Rs. ${remaining.toLocaleString('en-IN')}`,
    isFullSettlement: remaining <= 0,
    branding: {
      organizationName: officialName,
      hostelName: officialName,
      branchName: r.hostel || officialName,
      tagline: r.tagline || '',
      logo: r.logo || '',
      address: r.address || '',
      phone: r.phone || '',
      email: r.email || '',
    },
    student: {
      name: r.student_name,
      studentId: r.student_code || r.username,
      username: r.username,
      course: '',
      yearSemester: '',
      roomNo: r.room_no || 'N/A',
    },
    billing: {
      month: 'One-Time Security Deposit',
      dueDate: collectedDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      paymentDate: collectedDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      billingPeriod: 'Refundable Deposit Liability',
      numberOfDays: 'One-Time',
    },
    lineItems: [
      {
        index: 1,
        particulars: 'Security Deposit (Refundable Liability)',
        amount: totalRequired || paidAmount,
        isDeduction: false,
      },
      ...(r.previously_paid && r.previously_paid > 0
        ? [
            {
              index: 2,
              particulars: 'Amount Previously Paid',
              amount: r.previously_paid,
              isDeduction: true,
            },
          ]
        : []),
    ],
    financials: {
      subtotal: totalRequired || paidAmount,
      lateFee: 0,
      discount: 0,
      totalAmount: totalRequired || paidAmount,
      amountPaid: paidAmount,
      remainingBalance: remaining,
    },
    paymentDetails: {
      method: (r.payment_mode || 'CASH').toUpperCase(),
      transactionId: receiptNo.slice(-10).toUpperCase(),
      paidAmount,
      paymentStatus: remaining <= 0 ? 'Success' : 'Partial Success',
      bankOrApp:
        r.payment_mode === 'upi' ? 'UPI' : r.payment_mode === 'cash' ? 'Cash Counter' : 'Bank Transfer',
      receivedBy: r.admin_name || 'Authorized Hostel Representative',
    },
    verificationUrl: r.verificationUrl || `${origin}/verify-receipt?no=${encodeURIComponent(receiptNo)}`,
    depositReceiptNo: receiptNo,
    notes: [
      'This is an official receipt for a one-time refundable security deposit, held separately from monthly hostel fees.',
      'Refundable upon formal checkout subject to room clearance and hostel policy.',
      ...(r.notes ? [r.notes] : []),
    ],
  };
}

export async function generateSecurityDepositReceiptPDF(r: SecurityDepositReceiptData | FeeReceiptSnapshot) {
  const snap = isFeeReceiptSnapshot(r as ReceiptSnapshotInput)
    ? (r as FeeReceiptSnapshot)
    : depositToSnapshot(r as SecurityDepositReceiptData);
  return generateFeeReceiptPDF({ ...snap, receiptType: 'SECURITY_DEPOSIT' });
}

export async function downloadSecurityDepositReceipt(r: SecurityDepositReceiptData | FeeReceiptSnapshot) {
  const doc = await generateSecurityDepositReceiptPDF(r);
  const receiptNo = isFeeReceiptSnapshot(r as ReceiptSnapshotInput)
    ? (r as FeeReceiptSnapshot).receiptNo
    : (r as SecurityDepositReceiptData).receipt_no;
  const sanitized = String(receiptNo || 'Deposit').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`SecurityDeposit-Receipt-${sanitized}.pdf`);
}

export async function downloadBothReceipts(
  feeReceipt: ReceiptSnapshotInput,
  depositReceipt: SecurityDepositReceiptData | FeeReceiptSnapshot
) {
  await downloadFeeReceipt(feeReceipt);
  await new Promise((resolve) => setTimeout(resolve, 350));
  await downloadSecurityDepositReceipt(depositReceipt);
}

export async function getFeeReceiptBlob(r: ReceiptSnapshotInput): Promise<Blob> {
  const doc = await generateFeeReceiptPDF(r);
  return doc.output('blob');
}

export async function getSecurityDepositReceiptBlob(r: SecurityDepositReceiptData | FeeReceiptSnapshot): Promise<Blob> {
  const doc = await generateSecurityDepositReceiptPDF(r);
  return doc.output('blob');
}

export async function generateReceiptPDF(r: ReceiptSnapshotInput) {
  return generateFeeReceiptPDF(r);
}

export async function downloadReceipt(r: ReceiptSnapshotInput) {
  return downloadFeeReceipt(r);
}

export interface HistoryReceiptData {
  student_name: string;
  username: string;
  room_no: string | null;
  hostel: string;
  organizationName?: string;
  logo?: string;
  payments: Array<{
    payment_date: string;
    month: string;
    amount: number;
    payment_mode: string;
    receipt_no: string;
  }>;
}

export async function generateHistoryReceipt(data: HistoryReceiptData) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const logoAsset = await loadLogoForPdf(data.logo);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const officialName = String(data.organizationName || data.hostel || 'Hostel').trim();
  let y = 40;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, W, 82, 'F');
  let tx = 40;
  if (logoAsset) {
    try {
      const fitted = fitInsideBox(logoAsset.width, logoAsset.height, 42, 42);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(38, 19, 46, 46, 6, 6, 'F');
      doc.addImage(logoAsset.dataUrl, logoAsset.format, 40 + (42 - fitted.w) / 2, 21 + (42 - fitted.h) / 2, fitted.w, fitted.h, undefined, 'FAST');
      tx = 96;
    } catch {
      tx = 40;
    }
  }
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(officialName, tx, 40);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Official Payment History Ledger', tx, 58);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('PAYMENT HISTORY', W - 40, 40, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, W - 40, 58, { align: 'right' });

  y = 110;
  doc.setTextColor(20, 20, 20);
  doc.setFontSize(10);

  const row = (l: string, v: string) => {
    doc.setFont('helvetica', 'bold');
    doc.text(l, 40, y);
    doc.setFont('helvetica', 'normal');
    doc.text(v, 180, y);
    y += 18;
  };

  row('Student Name:', data.student_name);
  row('User ID:', data.username);
  row('Room No:', data.room_no || 'N/A');
  row('Hostel:', officialName);

  y += 16;
  const totalPaid = data.payments.reduce((sum, p) => sum + Number(p.amount), 0);

  autoTable(doc, {
    startY: y,
    head: [['Date', 'Receipt No.', 'Fee Month', 'Mode', 'Amount Paid']],
    body: data.payments.map((p) => [
      new Date(p.payment_date).toLocaleDateString('en-IN'),
      p.receipt_no,
      p.month,
      p.payment_mode.toUpperCase(),
      `Rs. ${p.amount.toLocaleString('en-IN')}`,
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    margin: { top: 40, left: 40, right: 40 },
  });

  const extHistoryDoc = doc as unknown as JsPdfWithPlugins;
  y = (extHistoryDoc.lastAutoTable?.finalY ?? y + 60) + 26;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Total Amount Paid:', 40, y);
  doc.text(`Rs. ${totalPaid.toLocaleString('en-IN')}`, W - 40, y, { align: 'right' });

  const footerY = H - 48;
  doc.setDrawColor(226, 232, 240);
  doc.line(40, footerY - 12, W - 40, footerY - 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(officialName, 40, footerY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Powered by Hosteliq', W - 40, footerY, { align: 'right' });

  return doc;
}

export async function downloadHistoryReceipt(data: HistoryReceiptData) {
  const doc = await generateHistoryReceipt(data);
  doc.save(`History-${data.username}-${Date.now()}.pdf`);
}

export async function getHistoryReceiptBlob(data: HistoryReceiptData): Promise<Blob> {
  const doc = await generateHistoryReceipt(data);
  return doc.output('blob');
}

/**
 * Prints the authoritative fee receipt cleanly.
 * Uses CSS print view ONLY when `#authoritative-fee-receipt-view` is mounted;
 * otherwise opens the generated branded PDF blob so printing never yields a blank page.
 */
export async function printFeeReceipt(r: ReceiptSnapshotInput) {
  const hasMountedReceipt =
    typeof document !== 'undefined' && Boolean(document.getElementById('authoritative-fee-receipt-view'));

  if (hasMountedReceipt) {
    document.body.classList.add('printing-receipt');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-receipt');
    }, 1200);
    return;
  }

  const doc = await generateFeeReceiptPDF(r);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.focus();
  }
}

export async function printSecurityDepositReceipt(r: SecurityDepositReceiptData | FeeReceiptSnapshot) {
  const doc = await generateSecurityDepositReceiptPDF(r);
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.focus();
  }
}
