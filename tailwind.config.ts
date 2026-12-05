export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: "#0d5c54",
        secondary: "#111111",
        accent: "#5f969c",
        background: "#ffffff",
        card: "#f9f9f9",
        border: "#e0e0e0",
        text: "#000000",
        textLight: "#6c757d",
        success: "#10b981",
        error: "#ef4444",
      },
    },
  },
  plugins: [],
} satisfies Config