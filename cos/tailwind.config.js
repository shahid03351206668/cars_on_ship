/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
  extend: {
    // `dwide` = from 1280px: the Seller and Buyer dashboards use it where they used `2xl` (1536px), so a 1280px laptop shows the same
    // layout as a desktop (their shell is drawn at 0.8 scale, see hooks/useDesktopZoom.ts). The public site still uses the real `2xl`.
    screens: { xs: '480px', dwide: '1280px' },
    fontFamily: {
      sans: ['Fira Sans', 'sans-serif'],

    },
    colors: {
      sidebar: {
        DEFAULT: "hsl(var(--sidebar))",
        foreground: "hsl(var(--sidebar-foreground))",
        primary: "hsl(var(--sidebar-primary))",
        "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
        accent: "hsl(var(--sidebar-accent))",
        "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
        border: "hsl(var(--sidebar-border))",
        ring: "hsl(var(--sidebar-ring))",
      },
    },
  },
},

  plugins: [],
}