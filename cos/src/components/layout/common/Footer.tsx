import { Play, Linkedin, Instagram, Twitter, Facebook } from "lucide-react";
import type { LucideProps } from "lucide-react";
import LOGO from "../../../assets/icons/LogoFooter.svg";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getCsrfToken, BASE_URL } from "@/api/vehicles";


/**
 * Cars on Ship — Footer
 * Pixel-matched to the reference. Pure inline Tailwind, default font stack.
 *
 * To use your own logo asset instead of the inline SVG:
 *   import LOGO from "../../../assets/logo.svg";
 *   <img src={LOGO} alt="Cars on Ship" className="w-[84px] h-auto shrink-0" />
 */

// changed second COLUMNS title to type, third COLUMNS to Quick Links

const SOCIAL_LINKS_DOCTYPE = "Social Links"
const SOCIAL_LINKS_FIELDNAMES = ["youtube", "facebook", "twitter", "linkedin", "instagram", "tiktok"]

async function fetchSocialLinks(): Promise<Record<string, string>> {
  const url = new URL(
    `/api/resource/${encodeURIComponent(SOCIAL_LINKS_DOCTYPE)}/${encodeURIComponent(SOCIAL_LINKS_DOCTYPE)}`,
    BASE_URL
  )
  url.searchParams.append("fields", JSON.stringify(SOCIAL_LINKS_FIELDNAMES))

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })

  if (!res.ok) throw new Error("Failed to load social links")
  const json = await res.json()
  return json?.data ?? {}
}

// "Footer" is a Single doctype: left_side_content (paragraph under the logo),
// contact_us (the phone number), bottom_bar_left (copyright line) and
// bottom_bar_right (the e-mail address).
interface FooterContent {
  left_side_content?: string
  contact_us?: string
  bottom_bar_left?: string
  bottom_bar_right?: string
}

async function fetchFooterContent(): Promise<FooterContent> {
  const url = new URL(`/api/resource/${encodeURIComponent("Footer")}/${encodeURIComponent("Footer")}`, BASE_URL)
  url.searchParams.append(
    "fields",
    JSON.stringify(["left_side_content", "contact_us", "bottom_bar_left", "bottom_bar_right"])
  )

  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: { "X-Frappe-CSRF-Token": getCsrfToken() },
  })
  if (!res.ok) throw new Error("Failed to load footer content")
  return (await res.json())?.data ?? {}
}

// The Footer fields can be Text Editor fields, which hold HTML (with their own
// inline colours and sizes). Keep the text and links, but drop the editor's
// styling so the footer's own colours and sizes apply.
const footerHtml = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\s(?:style|class)="[^"]*"/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")

const footerText = (value: string) => value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()

function useFooterContent() {
  return useQuery({
    queryKey: ["footer-content"],
    queryFn: fetchFooterContent,
    staleTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
  })
}

function useSocialLinks() {
  return useQuery({
    queryKey: ["social-links"],
    queryFn: fetchSocialLinks,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  })
}

// lucide-react has no TikTok glyph (it's a generic icon set, not a brand
// pack) — this is the standard single-color TikTok "note" mark. Typed
// with LucideProps so it slots into SOCIALS_CONFIG alongside the real
// lucide icons below and accepts the same size/strokeWidth props (the
// stroke width is simply unused — this is a filled glyph, not stroke-based).
function TikTokIcon({ size = 16 }: LucideProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.6 5.82s.51.5 0 0A4.278 4.278 0 0 1 15.54 3h-3.09v12.4a2.592 2.592 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6c0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64c0 3.33 2.76 5.7 5.69 5.7c3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48Z" />
    </svg>
  )
}

const SOCIALS_CONFIG = [
  { Icon: Play, key: "youtube" },
  { Icon: Linkedin, key: "linkedin" },
  { Icon: Instagram, key: "instagram" },
  { Icon: Twitter, key: "twitter" },
  { Icon: Facebook, key: "facebook" },
  { Icon: TikTokIcon, key: "tiktok" },
]

const COLUMNS = [
  { title: "Makers", items: ["Audi", "Bmw", "Honda", "Mazda", "Mercedes", "Toyota", "Volkswagen", "Volvo"] },
  { title: "Type", items: ["Coupe", "Hatchback", "Mpv", "Pick Up", "Sedan", "Station Wagon", "Suv"] },
  { title: "Quick Links", items: ["How to Buy", "About Us", "Updates", "Contact Us", "Terms And Conditions", "Privacy Policy"] },
];
//routes added
const QUICK_LINKS_ROUTES: Record<string, string> = {
  "How to Buy": "/how-to-buy",
  "About Us": "/aboutus",
  "Updates": "/update",
  "Contact Us": "/contact",
  "Terms And Conditions": "/terms",
};



// function CarsLogo() {
//   return (
//     <svg className="w-[84px] h-auto shrink-0" viewBox="0 0 104 60" fill="none" aria-hidden="true">
//       <path
//         d="M14 9 C8 9 5.5 13 6.6 18.2 L12.8 45.5 C13.9 50.8 18 54 23.6 54 L80.4 54 C86 54 90.1 50.8 91.2 45.5 L97.4 18.2 C98.5 13 96 9 90 9 Z"
//         fill="#FC7844"
//       />
//       <path d="M24 22.5 L47 28.8 L45 35 L24 29.8 Z" fill="#151517" />
//       <path d="M80 22.5 L57 28.8 L59 35 L80 29.8 Z" fill="#151517" />
//     </svg>
//   );
// }

export default function Footer() {
  const navigate = useNavigate();
  const { data: socialLinks } = useSocialLinks();
  const { data: footerContent } = useFooterContent();
  const leftText = footerContent?.left_side_content?.trim() ?? "";
  const phone = footerText(footerContent?.contact_us ?? "");
  const bottomLeft = footerContent?.bottom_bar_left?.trim() ?? "";
  const bottomRight = footerContent?.bottom_bar_right?.trim() ?? "";
  return (
    <footer className="relative bg-[#111113] text-white">
      {/* top edge highlight */}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
      />

      {/* Main */}
      <div className="mx-auto max-w-none px-6 pt-[86px] pb-[78px] lg:w-[76%] lg:px-0">
        <div className="flex flex-col gap-12 lg:flex-row lg:items-stretch lg:gap-0">

          {/* Brand column */}
          <div className="lg:basis-[30%] lg:shrink-0">
            <div className="flex items-center gap-[14px]">
              {/* <CarsLogo />
              <span className="text-[28px] font-semibold leading-none tracking-tight text-[#d0d0d3]">
                Cars on Ship
              </span> */}
              <img height={32} width={182} src={LOGO} alt="logo" />
            </div>
            

            {/* Whatever is in the Footer doctype's left_side_content (plain text or
                formatted text). */}
            {leftText &&
              (leftText.includes("<") ? (
                <div
                  className="mt-[34px] max-w-[330px] text-[15px] leading-[1.7] text-[#9a9a9e] [&_p]:m-0"
                  dangerouslySetInnerHTML={{ __html: footerHtml(leftText) }}
                />
              ) : (
                <p className="mt-[34px] max-w-[330px] whitespace-pre-line text-[15px] leading-[1.7] text-[#9a9a9e]">
                  {leftText}
                </p>
              ))}

            <div className="mt-[38px] flex gap-3">
              {SOCIALS_CONFIG.map(({ Icon, key }) => (
                <a
                  key={key}
                  href={socialLinks?.[key] || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={key}
                  className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-white/[0.14] text-[#c9c9cc] transition-colors hover:border-[#FC7844] hover:text-[#FC7844]"
                >
                  <Icon size={16} strokeWidth={1.75} />
                </a>
              ))}
            </div>

            {phone && (
              <div className="mt-10">
                <p className="text-[20px] font-bold text-[#f2f2f3]">Contact Us:</p>
                <a
                  href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                  className="mt-[9px] inline-block text-[28px] font-semibold tracking-wide text-[#FC7844] transition-colors hover:text-[#e86a35]"
                >
                  {phone}
                </a>
              </div>
            )}
          </div>

          {/* spacer widens the brand-to-list gap on desktop */}
          <div aria-hidden="true" className="hidden lg:block lg:basis-[3.5%] lg:shrink-0" />

          {/*
            Link columns.
            - Mobile (< sm):        1 column  (grid-cols-1)
            - Tablet (sm – < lg):   2 columns (sm:grid-cols-2) — the 3rd
              "Makers" block simply wraps onto its own row underneath.
            - Laptop/desktop (lg+): 3 columns (lg:grid-cols-3), with the
              original hairline dividers reinstated between them via
              divide-x (only active at lg, so mobile/tablet stay divider-free).
            gap-x/gap-y handle spacing at every breakpoint; lg:gap-x-0 hands
            spacing duties over to the divider's own horizontal padding so
            the lg layout keeps its original look.
          */}
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 lg:gap-x-0 lg:divide-x lg:divide-white/[0.13]">
            {COLUMNS.map((col, idx) => (
              <div key={`col-${idx}`} className="min-w-0 lg:px-5 lg:first:pl-0 lg:last:pr-0">
                <h4 className="mb-8 text-[24px] font-semibold text-[#f3f3f4]">{col.title}</h4>
                <ul className="flex flex-col gap-4">
                  {/* {col.items.map((item) => (
                    <li key={item}>
                      <a href="#" className="text-[16px] text-[#b0b0b4] transition-colors hover:text-[#FC7844]">
                        {item}
                      </a>
                    </li>
                  ))} */}
                  {col.items.map((item) => (
                    <li key={item}>
                      {col.title === "Makers" ? (
                        <button
                          onClick={() => navigate("/cars", { state: { make: item } })}
                          className="text-[16px] text-[#b0b0b4] transition-colors hover:text-[#FC7844] text-left"
                        >
                          {item}
                        </button>
                      ) : col.title === "Type" ? (
                        <button
                          onClick={() => navigate("/cars", { state: { bodyTypes: [item] } })}
                          className="text-[16px] text-[#b0b0b4] transition-colors hover:text-[#FC7844] text-left"
                        >
                          {item}
                        </button>
                      ) : col.title === "Quick Links" && QUICK_LINKS_ROUTES[item] ? (
                        <button
                          onClick={() => navigate(QUICK_LINKS_ROUTES[item])}
                          className="text-[16px] text-[#b0b0b4] transition-colors hover:text-[#FC7844] text-left"
                        >
                          {item}
                        </button>
                      ) : (
                        <a href="#" className="text-[16px] text-[#b0b0b4] transition-colors hover:text-[#FC7844]">
                          {item}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="bg-[#212123]">
        <div className="mx-auto flex max-w-none flex-wrap items-center justify-between gap-2.5 px-6 py-[22px] lg:w-[76%] lg:px-0">
          <div
            className="text-[15px] text-[#a9a9ad] [&_p]:m-0 [&_a]:text-[#a9a9ad]"
            dangerouslySetInnerHTML={{ __html: footerHtml(bottomLeft) }}
          />
          <div
            className="text-[15px] text-[#FC7844] [&_p]:m-0 [&_a]:text-[#FC7844] [&_a:hover]:underline"
            dangerouslySetInnerHTML={{ __html: footerHtml(bottomRight) }}
          />
        </div>
      </div>
    </footer>
  );
}