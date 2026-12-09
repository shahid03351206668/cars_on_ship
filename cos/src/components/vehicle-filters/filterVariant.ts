import { createContext, useContext } from "react"

export type FilterVariant = "default" | "figma"

export const FilterVariantContext = createContext<FilterVariant>("default")

export const useFilterVariant = () => useContext(FilterVariantContext)
