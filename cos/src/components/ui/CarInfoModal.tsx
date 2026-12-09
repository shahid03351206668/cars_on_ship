import { useState } from 'react';

interface Year {
  name: string;
  year?: string;
}

interface Make {
  name: string;
}

interface Model {
  name: string;
  make?: string;
}

interface Variant {
  name: string;
  model?: string;
}

interface CarInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (carInfo: { year: string; make: string; model: string; variant: string }) => void
  years: Year[];
  makes: Make[];
  models: Model[];
  variants: Variant[];
  selectedYear: string;
  selectedMake: string;
  selectedModel: string;
  selectedVariant?: string;
  onYearChange: (year: string) => void;
  onMakeChange: (make: string) => void;
  onModelChange: (model: string) => void;
  onVariantChange: (variant: string) => void;
}


interface ColumnListProps<T extends { name: string }> {
  items: T[];
  selected: string;
  onSelect: (name: string) => void;
  placeholder: string;
  loading?: boolean;
}

const ColumnList = <T extends { name: string }>({
  items,
  selected,
  onSelect,
  placeholder,
  loading
}: ColumnListProps<T>) => (
  <div className="overflow-hidden h-64 sm:h-72 md:h-80 pt-4 sm:pt-6">
    {!loading && items.length > 0 ? (
      <div className="car-modal-scroll h-full overflow-y-auto">
        {items.map((item) => (
          <button
            key={item.name}
            type="button"
            onClick={() => onSelect(item.name)}
            className={`w-full text-left text-[11px] sm:text-xs text-black pl-4 sm:pl-6 md:pl-8 pr-2 rounded-md py-2 border-b border-gray-100 transition-colors ${
              selected === item.name
                ? 'bg-[#f2f2f2] text-black font-medium'
                : 'text-gray-700 hover:bg-gray-50'
            }`}
          >
            {item.name}
          </button>
        ))}
      </div>
    ) : (
      <div className="flex items-center justify-center h-full text-xs sm:text-sm text-gray-500 text-center px-2">
        {placeholder}
      </div>
    )}
  </div>
);

export default function CarInfoModal({ isOpen, onClose, onSelect, years, makes, models, variants, selectedYear, selectedMake, selectedModel, onYearChange, onMakeChange, onModelChange, onVariantChange }: CarInfoModalProps) {
  const [selectedVariant, setSelectedVariant] = useState('');

  if (!isOpen) return null;

  const isDone = Boolean(selectedYear && selectedMake && selectedModel);

  const handleDone = () => {
    if (selectedYear && selectedMake && selectedModel) {
      onSelect({
        year: selectedYear,
        make: selectedMake,
        model: selectedModel,
        variant: selectedVariant || ''
      });
      setSelectedVariant('');
    } else {
      alert('Please select year, make, and model');
    }
  };

  return (
    <>
      {/*
        Every scrollbar inside this modal — the vertical one in each
        column, the vertical one for the modal body, and the horizontal
        one that appears on narrow screens — shares the same treatment:
        a very thin #FC7844 thumb with no border radius on a light track.
        Firefox uses `scrollbar-width: thin` + `scrollbar-color`; WebKit
        browsers use the `::-webkit-scrollbar*` rules below.
      */}
      <style>{`
        .car-modal-scroll {
          scrollbar-width: thin;
          scrollbar-color: #FC7844 #e5e5e5;
        }
        .car-modal-scroll::-webkit-scrollbar {
          width: 4px;
          height: 4px;
        }
        .car-modal-scroll::-webkit-scrollbar-track {
          background: #e5e5e5;
          border-radius: 0;
        }
        .car-modal-scroll::-webkit-scrollbar-thumb {
          background-color: #FC7844;
          border-radius: 0;
        }
      `}</style>
      <div className="fixed inset-0 z-40 bg-black bg-opacity-40" onClick={onClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
        <div className="bg-white rounded-xl shadow-lg w-full max-w-3xl max-h-[95vh] sm:max-h-[85vh] overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 bg-white shrink-0">
            <h2 className="text-xs sm:text-sm font-semibold text-black">Your Car Info</h2>
            <button onClick={onClose} className="p-1 text-gray-500 rounded-full hover:bg-gray-100 shrink-0">
              <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Body: scrolls vertically on its own (thin #FC7844 scrollbar),
              and everything inside sits in a horizontally-scrollable track
              with a minimum width, so on narrow phones the 4 columns keep
              a usable width instead of getting squeezed unreadably — the
              user just swipes sideways to see Make / Model / Version.
              At sm+ the min-width is dropped since there's room for all
              4 columns side by side without scrolling. */}
          <div className="car-modal-scroll flex-1 overflow-y-auto">
            <div className="car-modal-scroll overflow-x-auto">
              <div className="min-w-[560px] sm:min-w-0">
                <div className="w-full bg-[#dfdfdf] py-3 sm:py-4">
                  <div className="grid grid-cols-4 gap-2 sm:gap-4">
                    <div className="text-[11px] sm:text-sm font-semibold text-black uppercase pl-4 sm:pl-6">Model Year</div>
                    <div className="text-[11px] sm:text-sm font-semibold text-black uppercase pl-4 sm:pl-6">Make</div>
                    <div className="text-[11px] sm:text-sm font-semibold text-black uppercase pl-4 sm:pl-6">Model</div>
                    <div className="text-[11px] sm:text-sm font-semibold text-black uppercase pl-4 sm:pl-6">
                      Version <span className="text-black">(Optional)</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 sm:gap-4">
                  <ColumnList
                    items={years}
                    selected={selectedYear}
                    onSelect={onYearChange}
                    placeholder="Select Year"
                  />
                  <ColumnList
                    items={selectedYear ? makes : []}
                    selected={selectedMake}
                    onSelect={onMakeChange}
                    placeholder="Select Make"
                    loading={!selectedYear}
                  />
                  <ColumnList
                    items={selectedMake ? models : []}
                    selected={selectedModel}
                    onSelect={onModelChange}
                    placeholder="Select Model"
                    loading={!selectedMake}
                  />
                  <ColumnList
                    items={selectedModel && selectedYear ? variants : []}
                    selected={selectedVariant}
                    onSelect={(variant) => {
                      setSelectedVariant(variant);
                      onVariantChange(variant);
                    }}
                    placeholder={!selectedYear ? "Select Year first" : !selectedModel ? "Select Model first" : "Select Version"}
                    loading={!selectedModel || !selectedYear}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 px-4 sm:px-6 py-3 sm:py-4 border-t border-gray-200 bg-[#dfdfdf] shrink-0">
            {/* <button onClick={onClose} className="px-5 py-2 font-medium text-gray-700 transition border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button> */}
            <button
              onClick={handleDone}
              disabled={!isDone}
              className={`px-5 sm:px-6 py-2 text-sm sm:text-base font-medium text-white transition rounded-lg disabled:cursor-not-allowed ${
                isDone ? 'bg-[#FC7844] hover:bg-[#e56a3a]' : 'bg-[#969696]'
              }`}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </>
  );
}