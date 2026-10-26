import React, { Suspense } from "react";
import { Box, Flex, Spinner } from "@chakra-ui/react";
import { Outlet, useLocation } from "react-router-dom";
import { NotificationsProvider } from "../../context/NotificationsContext";
import { BrandingProvider } from "../../context/BrandingContext";
import Sidebar, { SIDEBAR_WIDTH } from "./Sidebar";
import TopNavbar from "./TopNavbar";
import MobileBottomNav, { BOTTOM_NAV_HEIGHT } from "./MobileBottomNav";

const PageFallback = () => (
  <Flex justify="center" align="center" minH="50vh">
    <Spinner thickness="4px" speed="0.65s" emptyColor="gray.200" color="blue.500" size="xl" />
  </Flex>
);

// Re-mounts on route change so every page gets the same fade-in.
const PageTransition = ({ children }) => {
  const { pathname } = useLocation();
  return (
    <Box
      key={pathname}
      sx={{
        animation: "pageFadeSlide 0.25s cubic-bezier(0.25,0.46,0.45,0.94) both",
        "@keyframes pageFadeSlide": {
          from: { opacity: 0, transform: "translateY(10px)" },
          to: { opacity: 1, transform: "translateY(0)" },
        },
      }}
    >
      {children}
    </Box>
  );
};

/**
 * The one and only app shell:
 *   sidebar (desktop) | bottom nav (mobile)
 *   top navbar (title, UTC time, notifications, user menu)
 *   <Outlet />  <- only this part changes when the route changes
 */
const AppLayout = () => (
  <BrandingProvider>
  <NotificationsProvider>
    <Box minH="100vh" bg="white" maxW="100%" overflowX="clip">
      <Box
        display={{ base: "none", md: "block" }}
        position="fixed"
        top={0}
        left={0}
        h="100vh"
        w={SIDEBAR_WIDTH}
        zIndex="sticky"
      >
        <Sidebar />
      </Box>

      <Box display={{ base: "block", md: "none" }}>
        <MobileBottomNav />
      </Box>

      <Flex direction="column" ml={{ base: 0, md: SIDEBAR_WIDTH }} minW={0} minH="100vh">
        <TopNavbar />
        <Box
          as="main"
          flex={1}
          minW={0}
          p={{ base: 3, md: 4 }}
          pb={{ base: `calc(${BOTTOM_NAV_HEIGHT} + 16px)`, md: 4 }}
        >
          <PageTransition>
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </PageTransition>
        </Box>
      </Flex>
    </Box>
  </NotificationsProvider>
  </BrandingProvider>
);

export default AppLayout;
