// components/layout/common/sidebar-item.tsx
import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { ChevronRight, ChevronUp } from 'lucide-react'

export type SidebarItemType = {
  label: string
  icon?: React.ReactNode
  url: string
  badge?: number
  disabled?: boolean
  /** With `children`: a plain, open-by-default section heading ("Requests") instead of an icon dropdown. */
  section?: boolean
  children?: SidebarItemType[]
}

type SidebarItemProps = {
  item: SidebarItemType
  /** Newer look: the active item is a dark grey pill instead of white. */
  modern?: boolean
  /** Called only when a real navigation link is clicked (not the dropdown toggle). */
  onNavigate?: () => void
}

function IconWrapper({ children, isActive }: { children: React.ReactNode; isActive: boolean }) {
  return (
    <span
      className="flex items-center justify-center w-[18px] h-[18px] shrink-0 transition-all"
      style={{
        filter: isActive
          ? 'brightness(0)'
          : 'brightness(0) invert(1)'
      }}
    >
      {children}
    </span>
  )
}

function ChildIconWrapper({ children, isActive }: { children: React.ReactNode; isActive: boolean }) {
  return (
    <span
      className="flex items-center justify-center w-4 h-4 shrink-0 transition-all"
      style={{
        filter: isActive
          ? 'brightness(0)'
          : 'brightness(0) invert(1)'
      }}
    >
      {children}
    </span>
  )
}

export function SidebarItem({ item, onNavigate, modern = false }: SidebarItemProps) {
  const [isOpen, setIsOpen] = useState(!!item.section)
  const hasChildren = item.children && item.children.length > 0

  if (hasChildren && item.section) {
    return (
      <div className="w-[249px]">
        <div className="w-[90%] ml-auto border-t border-[#6B6B6B] my-3"></div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setIsOpen((p) => !p)
          }}
          className="flex w-full items-center justify-between pl-6 pr-4 py-2 text-[15px] text-white"
        >
          <span>{item.label}</span>
          <ChevronUp className={`h-4 w-4 transition-transform duration-200 ${isOpen ? '' : 'rotate-180'}`} />
        </button>

        {isOpen && (
          <div className="mt-1 flex flex-col items-center space-y-2">
            {item.children!.map((child) => (
              <SidebarItem key={child.label} item={child} modern={modern} onNavigate={onNavigate} />
            ))}
          </div>
        )}
      </div>
    )
  }

  if (hasChildren) {
    return (
      <div>
        <div className="w-[90%] ml-auto border-t border-[#6B6B6B] mb-[12px]"></div>

        <button
          type="button"
          onClick={(e) => {
            // Only toggle the dropdown — must NOT bubble up and close the drawer.
            e.stopPropagation()
            setIsOpen(p => !p)
          }}
          className="pl-6 flex items-center w-[249px] gap-3 px-3 py-[9px] text-md justify-center transition-colors rounded-xl text-white hover:bg-white/[0.08] hover:text-white"
        >
          <span
            className="flex items-center justify-center w-[18px] h-[18px] shrink-0 transition-all"
            style={{ filter: 'brightness(0) invert(1)' }}
          >
            {item.icon}
          </span>
          <span className="flex-1 text-left truncate">{item.label}</span>
          <ChevronRight
            className={`h-[14px] w-[14px] shrink-0 text-white transition-transform duration-200 ${
              isOpen ? 'rotate-90' : ''
            }`}
          />
        </button>
         {!isOpen && <div className="w-[90%] ml-auto border-t border-[#6B6B6B] mt-[12px]"></div>}

        {isOpen && (
          <div className="mt-0.5 ml-[18px] space-y-2 pl-3">
            {item.children!.map((child, index) => (
              <NavLink
                key={index}
                to={child.url}
                end
                onClick={() => onNavigate?.()}
                className={({ isActive }: { isActive: boolean }) =>
                  `flex items-center gap-4 rounded-xl px-3 py-[7px] text-md transition-colors ${
                    isActive
                      ? 'bg-white text-black font-medium'
                      : 'text-white hover:bg-white/[0.08] hover:text-white'
                  }`
                }
              >
                {({ isActive }: { isActive: boolean }) => (
                  <>
                    {child.icon && (
                      <ChildIconWrapper isActive={isActive}>
                        {child.icon}
                      </ChildIconWrapper>
                    )}
                    <span className="truncate">{child.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        )}
      </div>
    )
  }

  if (item.disabled) {
    return (
      <div className="flex items-center gap-4 px-3 py-[9px] text-md rounded-xl w-[249px] pl-6 opacity-40 cursor-not-allowed select-none text-white">
        <IconWrapper isActive={false}>
          {item.icon}
        </IconWrapper>
        <span className="flex-1 truncate">{item.label}</span>
        <span className="text-[9px] font-medium text-white/50 whitespace-nowrap pr-1">(Coming Soon)</span>
      </div>
    )
  }

  return (
    <NavLink
      to={item.url}
      end
      onClick={() => onNavigate?.()}
      className={({ isActive }: { isActive: boolean }) =>
        `flex items-center justify-center gap-4 px-3 py-[9px] text-md transition-colors rounded-xl w-[249px] pl-6 ${
          isActive
            ? (modern ? 'bg-[#3A3A3C] text-white' : 'bg-white')
            : 'text-white hover:bg-white/[0.08] hover:text-white'
        }`
      }
    >
      {({ isActive }: { isActive: boolean }) => (
        <>
          <IconWrapper isActive={isActive && !modern}>
            {item.icon}
          </IconWrapper>
          <span className={`flex-1 truncate ${isActive && !modern ? 'text-black' : ''}`}>
            {item.label}
          </span>
          {item.badge !== undefined && item.badge > 0 && (
            <span className="ml-auto min-w-[18px] h-[18px] px-1 rounded-full bg-[#FC7844] text-white text-[10px] font-bold flex items-center justify-center leading-none flex-shrink-0">
              {item.badge > 99 ? '99+' : item.badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}