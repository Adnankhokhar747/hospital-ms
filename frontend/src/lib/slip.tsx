import type { ReactNode } from 'react'
import { useAuth } from './auth'

/**
 * Labels for thermal slips in English, Urdu or both (hospital setting "slip_language").
 * Values (names, numbers) stay as they are; only the captions change.
 */
const UR: Record<string, string> = {
  'OPD TOKEN': 'او پی ڈی ٹوکن',
  'Token': 'ٹوکن',
  'Patient': 'مریض',
  'MR #': 'ایم آر نمبر',
  'Age/Sex': 'عمر / جنس',
  'Phone': 'فون',
  'Date': 'تاریخ',
  'Complaint': 'شکایت',
  'Ref by': 'ریفر',
  'Fee': 'فیس',
  'Discount': 'رعایت',
  'Net': 'کل رقم',
  'Paid': 'ادا شدہ',
  'Balance': 'بقایا',
  'Booked by': 'بکنگ',
  'Room': 'کمرہ',
  'New visit': 'نیا معائنہ',
  'Follow-up': 'دوبارہ معائنہ',
  'Billed to': 'بل بنام',
  'Total': 'کل',
  'LABORATORY RECEIPT': 'لیبارٹری رسید',
  'Order #': 'آرڈر نمبر',
  'MEDICAL STORE · CASH MEMO': 'میڈیکل اسٹور · کیش میمو',
  'Bill #': 'بل نمبر',
  'Customer': 'گاہک',
  'On account': 'ادھار',
  'Doctor': 'ڈاکٹر',
  'DEPOSIT RECEIPT': 'رسید (پیشگی رقم)',
  'PAYMENT RECEIPT': 'رسید ادائیگی',
  'Admission #': 'داخلہ نمبر',
  'Bed': 'بستر',
  'Received': 'وصول شدہ',
  'Amount': 'رقم',
  'token_note': 'یہ ٹوکن صرف آج کے لیے ہے۔ براہ کرم اپنی باری کا انتظار کریں۔',
  'lab_note': 'رپورٹ لینے کے لیے یہ رسید ساتھ لائیں۔',
  'scan_note': 'رپورٹ موبائل پر دیکھنے کے لیے کیو آر کوڈ اسکین کریں',
  'pharmacy_note': 'پیکنگ درست ہونے پر دوائی 7 دن کے اندر اس بل کے ساتھ واپس ہو سکتی ہے۔',
  'get_well': 'اللہ آپ کو صحت دے',
}

const EN: Record<string, string> = {
  token_note: 'Valid for today only. Please wait for your turn.',
  lab_note: 'Collect your report with this receipt.',
  scan_note: 'Scan the QR code to see your report on mobile.',
  pharmacy_note: 'Medicines are returnable within 7 days with this bill, if packing is intact.',
  get_well: 'Get well soon.',
}

export function Ur({ children }: { children: ReactNode }) {
  return <span className="urdu" lang="ur" dir="rtl">{children}</span>
}

/** t('Patient') → "Patient", "مریض" or "Patient / مریض" depending on the hospital setting. */
export function useSlip() {
  const { user } = useAuth()
  const lang = user?.hospital?.settings?.slip_language ?? 'en'
  const footer = user?.hospital?.settings?.slip_footer ?? null

  const t = (key: string): ReactNode => {
    const en = EN[key] ?? key
    const ur = UR[key]
    if (!ur || lang === 'en') return en
    if (lang === 'ur') return <Ur>{ur}</Ur>
    return <>{en} <Ur>{ur}</Ur></>
  }
  /** Long sentences: on separate lines when both languages are printed. */
  const note = (key: string): ReactNode => {
    const ur = UR[key]
    if (!ur || lang === 'en') return EN[key] ?? key
    if (lang === 'ur') return <Ur>{ur}</Ur>
    return <><div>{EN[key] ?? key}</div><div><Ur>{ur}</Ur></div></>
  }

  return { t, note, lang, footer }
}
