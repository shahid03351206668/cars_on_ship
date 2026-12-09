// src/pages/app/PageNotFound.tsx
import { Link } from "react-router-dom"

export default function PageNotFound() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-semibold text-[#FC7844]">404</p>
      <h1 className="mt-2 text-3xl font-bold text-[#212123] sm:text-4xl">
        Page not found
      </h1>
      <p className="mt-3 max-w-md text-sm text-black/50">
        The page you're looking for doesn't exist or may have been moved.
      </p>
      <Link
        to="/"
        className="mt-6 rounded-xl bg-[#212123] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#111113]"
      >
        Back to home
      </Link>
    </div>
  )
}