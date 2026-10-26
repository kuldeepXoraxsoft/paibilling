import { extendTheme } from "@chakra-ui/react";

// One place that defines how the app looks. Pages should use
//   <Text textStyle="label">, <Card variant="app">, default Button/Input/Select size
// instead of hard-coding fontSize / borderRadius / colors per page.
const theme = extendTheme({
  fonts: {
    heading: `'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`,
    body: `'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`,
  },

  // Typography scale (replaces ~340 fontSize="xs", ~240 "sm", 57 "11px", 50 "12px", 48 "13px" ...)
  textStyles: {
    pageTitle:    { fontSize: "20px", fontWeight: 600, color: "gray.100", lineHeight: 1.3 },
    subtitle:      { fontSize: "xs",   fontWeight: 400, color: "gray.100" },
    sectionTitle: { fontSize: "md",   fontWeight: 600, color: "gray.700" },
    cardTitle:    { fontSize: "sm",   fontWeight: 600, color: "gray.700" },
    body:         { fontSize: "sm",   fontWeight: 400, color: "gray.700" },
    label:        { fontSize: "12px", fontWeight: 600, color: "gray.500" },
    caption:      { fontSize: "xs",   fontWeight: 400, color: "gray.500" },
    overline:     { fontSize: "10px", fontWeight: 700, color: "gray.400", letterSpacing: "0.08em", textTransform: "uppercase" },
    statValue:    { fontSize: "2xl",  fontWeight: 700, color: "gray.800", lineHeight: 1, fontVariantNumeric: "tabular-nums" },
  },

  components: {
    Button: {
      baseStyle: { borderRadius: "8px", fontWeight: 600 },
      defaultProps: { size: "sm" },
    },
    Input: {
      sizes: { sm: { field: { h: "36px", fontSize: "13px", borderRadius: "8px" } } },
      defaultProps: { size: "sm" },
    },
    Select: {
      sizes: { sm: { field: { h: "36px", fontSize: "13px", borderRadius: "8px" } } },
      defaultProps: { size: "sm" },
    },
    Textarea: {
      sizes: { sm: { fontSize: "13px", borderRadius: "8px" } },
      defaultProps: { size: "sm" },
    },
    Card: {
      variants: {
        app: {
          container: {
            bg: "white",
            border: "1px solid",
            borderColor: "gray.200",
            borderRadius: "12px",
            boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 6px 16px rgba(16,24,40,0.05)",
          },
        },
      },
    },
    Modal: {
      baseStyle: { dialog: { borderRadius: "12px", overflow: "hidden" } },
    },
  },

  styles: {
    global: {
      /* Firefox */
      "*": { scrollbarWidth: "thin", scrollbarColor: "#d3d3d3 transparent" },
      /* Chrome, Edge, Safari */
      "*::-webkit-scrollbar": { width: "8px", height: "8px" },
      "*::-webkit-scrollbar-track": { background: "transparent" },
      "*::-webkit-scrollbar-thumb": { backgroundColor: "#d3d3d3", borderRadius: "4px" },
      "*::-webkit-scrollbar-thumb:hover": { backgroundColor: "#a9a9a9" },
    },
  },
});

export default theme;
