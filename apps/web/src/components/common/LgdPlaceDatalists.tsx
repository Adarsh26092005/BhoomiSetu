import { getDistrictsByStateName } from '@/data/indiaAdministrativeData'
import { useLgdPlaceSuggestions } from '@/services/geography.service'

/**
 * Suggestion lists of official LGD names for a tehsil and a village, for the State/UT and
 * district already chosen. Point inputs at them with `list={`${idPrefix}-tehsils`}` and
 * `list={`${idPrefix}-villages`}`. The inputs stay free text: a town, or a name the citizen's
 * record spells differently, is still accepted and checked by the officer.
 */
export function LgdPlaceDatalists({ idPrefix, state, district, tehsil, village }: { idPrefix: string; state: string; district: string; tehsil: string; village: string }) {
    const districtLgdCode = state && district ? getDistrictsByStateName(state).find((d) => d.name === district)?.lgdCode : undefined
    const places = useLgdPlaceSuggestions(districtLgdCode, tehsil, village)
    return (
        <>
            <datalist id={`${idPrefix}-tehsils`}>{places.tehsils.map((n) => <option key={n} value={n} />)}</datalist>
            <datalist id={`${idPrefix}-villages`}>{places.villages.map((n) => <option key={n} value={n} />)}</datalist>
        </>
    )
}
