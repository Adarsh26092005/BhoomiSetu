import { useMemo } from 'react';
import { X } from 'lucide-react';
import { StateDistrictSelector } from '@/components/common/StateDistrictSelector';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { getDistrictsByStateName } from '@/data/indiaAdministrativeData';

/**
 * Project location: State / UT dropdown (all 28 states and 8 UTs), then a district dropdown limited to
 * that State / UT, then optional further districts for corridors that cross district lines.
 * Only official names can be chosen. Routing finds the reviewing office by these names, and the
 * API rejects anything else.
 */
export function ProjectLocationFields({
  state,
  districts,
  onStateChange,
  onDistrictsChange,
  stateError,
  districtsError,
}: {
  state: string;
  districts: string[];
  onStateChange: (state: string) => void;
  onDistrictsChange: (districts: string[]) => void;
  stateError?: string;
  districtsError?: string;
}) {
  const [primary, ...additional] = districts;

  const remainingOptions = useMemo(
    () =>
      state
        ? getDistrictsByStateName(state)
            .filter((d) => !districts.includes(d.name))
            .map((d) => ({ value: d.name, label: d.name }))
        : [],
    [state, districts],
  );

  return (
    <div className="space-y-3 sm:col-span-2">
      <StateDistrictSelector
        stateId="project-state"
        districtId="project-district"
        stateLabel="State / Union Territory"
        districtLabel="District / City"
        stateValue={state}
        onStateChange={onStateChange}
        districtValue={primary ?? ''}
        onDistrictChange={(d) => onDistrictsChange(d ? [d, ...additional.filter((x) => x !== d)] : additional)}
        stateError={stateError}
        districtError={districtsError}
      />

      {state && primary && (
        <div className="space-y-2 rounded-lg border border-dashed border-ink-200 bg-ink-50/50 p-3">
          <SearchableSelect
            id="project-more-districts"
            label="Other districts this project crosses (optional)"
            value=""
            onChange={(d) => d && onDistrictsChange([...districts, d])}
            options={remainingOptions}
            placeholder={`Add another district in ${state}`}
            searchPlaceholder="Search District..."
          />
          {additional.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {additional.map((d) => (
                <span
                  key={d}
                  className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11px] font-medium text-brand-800"
                >
                  {d}
                  <button
                    type="button"
                    onClick={() => onDistrictsChange(districts.filter((x) => x !== d))}
                    className="rounded-full p-0.5 hover:bg-brand-100"
                    aria-label={`Remove ${d}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
