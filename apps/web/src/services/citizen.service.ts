import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './api-client'

export type CitizenProfileStatus = 'PENDING' | 'NEEDS_INFO' | 'VERIFIED' | 'REJECTED' | 'SUSPENDED'

export const ID_PROOF_TYPES = [
    { value: 'AADHAAR', label: 'Aadhaar', hint: '12 digits — only the last 4 are kept', placeholder: '1234 5678 9012' },
    { value: 'PAN', label: 'PAN card', hint: 'Format ABCDE1234F', placeholder: 'ABCDE1234F' },
    { value: 'VOTER_ID', label: 'Voter ID (EPIC)', hint: 'Format ABC1234567', placeholder: 'ABC1234567' },
    { value: 'PASSPORT', label: 'Passport', hint: 'Format A1234567', placeholder: 'A1234567' },
    { value: 'DRIVING_LICENCE', label: 'Driving licence', hint: 'As printed, e.g. MH1220110012345', placeholder: 'MH1220110012345' },
] as const
export type IdProofType = (typeof ID_PROOF_TYPES)[number]['value']

export const ID_PROOF_LABEL: Record<string, string> = Object.fromEntries(ID_PROOF_TYPES.map((t) => [t.value, t.label]))

export interface CitizenDocumentInfo {
    id: string
    category: string
    title: string
    fileName: string
    mimeType: string
    sizeBytes: number
    verificationStatus: string
    uploadedAt: string
}

export interface CitizenOwnProfile {
    id: string
    fullName: string
    fatherOrSpouseName: string | null
    dateOfBirth: string | null
    aadhaarLast4: string | null
    idProofType: string
    idProofNumberMasked: string
    addressLine: string | null
    state: string
    district: string
    tehsil: string | null
    village: string | null
    pincode: string | null
    status: CitizenProfileStatus
    verifyingOffice: string | null
    decidedAt: string | null
    createdAt: string
    documents: CitizenDocumentInfo[]
}

export interface CitizenRegistrationSummary {
    id: string
    fullName: string
    idProofType: string
    idProofNumberMasked: string
    state: string
    district: string
    tehsil: string | null
    village: string | null
    status: CitizenProfileStatus
    assignedOfficer: { id: string; fullName: string } | null
    assignedOrg: { id: string; name: string } | null
    decidedAt: string | null
    createdAt: string
    canDecide: boolean
    canAssign: boolean
}

export interface CitizenRegistrationDetail extends CitizenRegistrationSummary {
    fatherOrSpouseName: string | null
    dateOfBirth: string | null
    aadhaarLast4: string | null
    addressLine: string | null
    pincode: string | null
    email: string | null
    phone: string | null
    decisionRemarks: string | null
    documents: CitizenDocumentInfo[]
}

export interface Paginated<T> {
    items: T[]
    total: number
    page: number
    limit: number
    totalPages: number
}

export interface CitizenRegistrationQuery {
    status?: CitizenProfileStatus
    assigned?: 'me' | 'unassigned' | 'all'
    page?: number
    limit?: number
}

export interface EligibleOfficer {
    id: string
    fullName: string
    designation: string
    office: string
    level: 'DISTRICT' | 'STATE'
}

export interface RegistrationResult {
    status: CitizenProfileStatus
    routed: boolean
    message: string
}

function qs(params: Record<string, string | number | undefined>) {
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') sp.set(k, String(v))
    const s = sp.toString()
    return s ? `?${s}` : ''
}

export const citizenService = {
    register: (form: FormData) => apiClient.postForm<RegistrationResult>('/citizen/register', form),
    getOwnProfile: () => apiClient.get<CitizenOwnProfile>('/citizen/profile'),
    getOwnDocument: (documentId: string) => apiClient.getBlob(`/citizen/profile/documents/${documentId}/content`),

    listRegistrations: (q: CitizenRegistrationQuery) =>
        apiClient.get<Paginated<CitizenRegistrationSummary>>(
            `/citizen-services/registrations${qs({ status: q.status, assigned: q.assigned, page: q.page, limit: q.limit })}`,
        ),
    getRegistration: (id: string) => apiClient.get<CitizenRegistrationDetail>(`/citizen-services/registrations/${id}`),
    getRegistrationDocument: (id: string, documentId: string) =>
        apiClient.getBlob(`/citizen-services/registrations/${id}/documents/${documentId}/content`),
    decide: (id: string, body: { decision: 'VERIFY' | 'REJECT'; remarks: string }) =>
        apiClient.post<CitizenRegistrationDetail>(`/citizen-services/registrations/${id}/decision`, body),
    eligibleOfficers: (id: string) => apiClient.get<EligibleOfficer[]>(`/citizen-services/registrations/${id}/eligible-officers`),
    assign: (id: string, officerId: string) =>
        apiClient.post<CitizenRegistrationSummary>(`/citizen-services/registrations/${id}/assign`, { officerId }),
}

/** Opens a private document fetched with the user's token, in a new tab; the blob URL is short-lived. */
export async function openPrivateDocument(load: () => Promise<Blob>, fileName: string) {
    const blob = await load()
    const url = URL.createObjectURL(blob)
    const win = window.open(url, '_blank', 'noopener')
    if (!win) {
        const a = document.createElement('a')
        a.href = url
        a.download = fileName
        a.click()
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function useCitizenProfile() {
    return useQuery({ queryKey: ['citizen', 'profile'], queryFn: citizenService.getOwnProfile })
}

export function useCitizenRegistrations(q: CitizenRegistrationQuery) {
    return useQuery({
        queryKey: ['citizen-services', 'registrations', q],
        queryFn: () => citizenService.listRegistrations(q),
        placeholderData: keepPreviousData,
    })
}

export function useCitizenRegistration(id: string | undefined) {
    return useQuery({
        queryKey: ['citizen-services', 'registration', id],
        queryFn: () => citizenService.getRegistration(id!),
        enabled: !!id,
    })
}

export function useEligibleOfficers(id: string | undefined, enabled: boolean) {
    return useQuery({
        queryKey: ['citizen-services', 'eligible-officers', id],
        queryFn: () => citizenService.eligibleOfficers(id!),
        enabled: !!id && enabled,
    })
}

export function useDecideRegistration(id: string) {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (body: { decision: 'VERIFY' | 'REJECT'; remarks: string }) => citizenService.decide(id, body),
        meta: { inlineError: true },
        onSuccess: (data) => {
            qc.setQueryData(['citizen-services', 'registration', id], data)
            qc.invalidateQueries({ queryKey: ['citizen-services', 'registrations'] })
        },
    })
}

export function useAssignRegistration(id: string) {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: (officerId: string) => citizenService.assign(id, officerId),
        meta: { inlineError: true },
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['citizen-services'] })
        },
    })
}

/** Human-readable file size (B, KB, MB). */
export function formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
