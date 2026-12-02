export type Medicine = {
  id: number
  name: string
  generic_name: string | null
  form: string | null
  strength: string | null
  manufacturer: string | null
  barcode: string | null
  rack: string | null
  pack_size: number
  reorder_level: number
  purchase_price: string
  sale_price: string
  is_active: boolean
  stock?: number
  expired_stock?: number
  batches?: Batch[]
}

export type Batch = {
  id: number
  medicine_id: number
  batch_no: string
  expiry_date: string | null
  purchase_price: string
  sale_price: string
  qty: number
  medicine?: Pick<Medicine, 'id' | 'name' | 'strength' | 'form' | 'rack'>
}

export type PosItem = { id: number; name: string; strength: string | null; form: string | null; generic_name: string | null; rack: string | null; stock: number; price: number; next_expiry: string | null }

export type Supplier = { id: number; name: string; contact_person: string | null; phone: string | null; address: string | null; opening_balance: string; is_active: boolean; balance?: number }

export type SaleItem = { id: number; medicine_id: number; medicine_name: string; batch_no: string; expiry_date: string | null; qty: number; returned_qty: number; unit_price: string; line_total: string }

export type Sale = {
  id: number
  sale_no: string
  sale_date: string
  patient: { id: number; mr_no: string; name: string; phone?: string | null } | null
  customer_name: string | null
  customer_phone: string | null
  doctor?: { id: number; name: string } | null
  panel?: { id: number; name: string } | null
  gross: string
  discount: string
  net_amount: string
  paid_amount: string
  returned_amount: string
  payment_method: string
  reference_no: string | null
  created_at: string
  creator?: { id: number; name: string } | null
  items: SaleItem[]
  items_count?: number
  returns?: { id: number; return_no: string; return_date: string; amount: string; refund_amount: string; reason: string | null; creator?: { name: string } | null }[]
}

export type Purchase = {
  id: number
  purchase_no: string
  invoice_no: string | null
  purchase_date: string
  gross: string
  discount: string
  net_amount: string
  notes: string | null
  supplier: { id: number; name: string; phone?: string | null }
  creator?: { name: string } | null
  items_count?: number
  items?: { id: number; batch_no: string; expiry_date: string | null; qty: number; bonus_qty: number; purchase_price: string; sale_price: string; line_total: string; medicine: { id: number; name: string; strength: string | null } }[]
}

export const medLabel = (m: { name: string; strength?: string | null; form?: string | null }) =>
  [m.name, m.strength, m.form].filter(Boolean).join(' · ')
