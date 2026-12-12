/** Rupees as crore (1 crore = 10,000,000), the unit used for acquisition budgets. */
export function formatCrore(inr: number) {
    const cr = inr / 1e7
    if (cr === 0) return '₹0'
    if (cr < 1) return `₹${(inr / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 1 })} L`
    return `₹${cr.toLocaleString('en-IN', { maximumFractionDigits: cr < 100 ? 1 : 0 })} Cr`
}

export function formatHectares(ha: number) {
    return `${ha.toLocaleString('en-IN', { maximumFractionDigits: ha < 100 ? 1 : 0 })} ha`
}
