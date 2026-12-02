export type AssetCategory = { id: number; name: string; type: string; useful_life_years: number; is_active: boolean }

export type Maintenance = {
  id: number
  service_date: string
  type: string
  description: string
  vendor: string | null
  cost: string
  payment_method: string | null
  reference_no: string | null
  next_due_date: string | null
  expense_id: number | null
  creator?: { id: number; name: string } | null
}

export type Asset = {
  id: number
  asset_code: string
  name: string
  asset_category_id: number
  category?: { id: number; name: string; type?: string; useful_life_years?: number }
  department_id: number | null
  department?: { id: number; name: string } | null
  location: string | null
  assigned_to: string | null
  quantity: number
  brand: string | null
  model: string | null
  serial_no: string | null
  vendor: string | null
  vendor_phone: string | null
  invoice_no: string | null
  purchase_date: string
  purchase_cost: string
  payment_method: string | null
  reference_no: string | null
  useful_life_years: number
  salvage_value: string
  warranty_until: string | null
  amc_until: string | null
  next_service_date: string | null
  condition: string
  status: 'in_use' | 'in_store' | 'under_maintenance' | 'disposed'
  disposed_on: string | null
  disposal_value: string | null
  disposal_note: string | null
  notes: string | null
  monthly_depreciation: number
  accumulated_depreciation: number
  book_value: number
  alerts: string[]
  maintenances?: Maintenance[]
  schedule?: { year: number; depreciation: number; book_value_end: number }[]
  creator?: { id: number; name: string } | null
}

export type AssetMeta = {
  categories: AssetCategory[]
  departments: { id: number; name: string }[]
  types: string[]
  statuses: string[]
  conditions: string[]
  service_types: string[]
  next_code: string
}

export const alertLabel: Record<string, { text: string; tone: string }> = {
  service_overdue: { text: 'Service overdue', tone: 'bg-red-100 text-red-700' },
  service_due: { text: 'Service due', tone: 'bg-amber-100 text-amber-700' },
  warranty_ending: { text: 'Warranty ending', tone: 'bg-amber-100 text-amber-700' },
  amc_ending: { text: 'AMC ending', tone: 'bg-amber-100 text-amber-700' },
  amc_expired: { text: 'AMC expired', tone: 'bg-red-100 text-red-700' },
}

export const typeLabel = (t: string) => ({ furniture: 'Furniture', equipment: 'Equipment / machine', it: 'IT / computers', vehicle: 'Vehicle', building: 'Building', other: 'Other' } as Record<string, string>)[t] ?? t
