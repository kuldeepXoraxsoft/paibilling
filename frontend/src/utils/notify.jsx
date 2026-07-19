import { useCallback } from 'react';
import { 
  useToast, 
  Box, 
  Text, 
  HStack, 
  VStack, 
  IconButton, 
  Button, 
  Icon 
} from '@chakra-ui/react';
import { 
  CloseIcon, 
  CheckCircleIcon, 
  WarningIcon, 
  InfoIcon, 
  WarningTwoIcon 
} from '@chakra-ui/icons';
import { motion } from 'framer-motion'; // <-- Imported Framer Motion

// --- Static Theme Configuration ---
const TOAST_THEME = {
  success: { bg: 'green.50', border: 'green.200', title: 'green.800', desc: 'green.700', icon: CheckCircleIcon, iconColor: 'green.500' },
  error: { bg: 'red.50', border: 'red.200', title: 'red.800', desc: 'red.700', icon: WarningIcon, iconColor: 'red.500' },
  warning: { bg: 'orange.50', border: 'orange.200', title: 'orange.800', desc: 'orange.700', icon: WarningTwoIcon, iconColor: 'orange.500' },
  info: { bg: 'blue.50', border: 'blue.200', title: 'blue.800', desc: 'blue.700', icon: InfoIcon, iconColor: 'blue.500' },
};

/**
 * @typedef {'success' | 'error' | 'warning' | 'info'} NotifyStatus
 * * @typedef {Object} NotifyAction
 * @property {string} label - Button text
 * @property {Function} onClick - Function to run on click
 * * @typedef {Object} NotifyOptions
 * @property {string} [title]
 * @property {React.ReactNode} [description]
 * @property {NotifyStatus} [status]
 * @property {NotifyAction} [action]
 * @property {number} [duration]
 * @property {boolean} [isClosable]
 * @property {string} [position]
 * @property {string} [id]
 */

export default function useNotify() {
  const toast = useToast();

  const notify = (optsOrStatus, maybeDescription) => {
    let options = {};
    
    if (typeof optsOrStatus === 'string') {
      options = {
        status: optsOrStatus,
        description: maybeDescription,
      };
    } else if (optsOrStatus && typeof optsOrStatus === 'object') {
      options = { ...optsOrStatus };
      if (!options.description && maybeDescription) {
        options.description = maybeDescription;
      }
    }

    const status = options.status || 'info';
    const title = options.title || '';
    const description = options.description || '';
    const duration = options.duration !== undefined ? options.duration : 2000;
    const isClosable = options.isClosable !== undefined ? options.isClosable : true;
    const action = options.action;
    
    // Defaulting to bottom positions makes the most sense for slide-up animations
    const position = options.position || 'bottom-left'; 
    const theme = TOAST_THEME[status] || TOAST_THEME.info;

    toast({
      position,
      duration,
      isClosable,
      ...options,
      render: ({ onClose }) => (
        // --- Framer Motion Wrapper for Animation ---
        <motion.div
          layout
          initial={{ opacity: 0, y: 50, scale: 0.95 }} // Start 50px down, slightly scaled down
          animate={{ opacity: 1, y: 0, scale: 1 }}     // Slide up to normal position
          exit={{ opacity: 0, y: 20, scale: 0.95 }}    // Slide slightly down and fade out on exit
          transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }} // "Spring-like" ease out
        >
          <Box
            bg={theme.bg}
            borderWidth="1px"
            borderColor={theme.border}
            px={4}
            py={3}
            borderRadius="lg"
            boxShadow="md"
            minW="320px"
            maxW="400px"
            pointerEvents="auto"
          >
            <HStack align="start" spacing={3}>
              <Icon 
                as={theme.icon} 
                color={theme.iconColor} 
                boxSize={5} 
                mt={title ? "2px" : "0px"} 
              />
              
              <VStack align="start" flex={1} spacing={1}>
                {title && (
                  <Text fontSize="sm" fontWeight="600" color={theme.title} lineHeight="tight">
                    {title}
                  </Text>
                )}
                
                {description && (
                  <Box fontSize="sm" color={theme.desc} lineHeight="short">
                    {description}
                  </Box>
                )}
                
                {action && (
                  <Button
                    size="sm"
                    variant="link"
                    color={theme.title}
                    onClick={() => {
                      action.onClick();
                      onClose();
                    }}
                    mt={2}
                  >
                    {action.label}
                  </Button>
                )}
              </VStack>

              {isClosable && (
                <IconButton
                  aria-label="Close notification"
                  icon={<CloseIcon />}
                  color={theme.desc}
                  size="xs"
                  variant="ghost"
                  _hover={{ bg: 'blackAlpha.100' }}
                  onClick={onClose}
                />
              )}
            </HStack>
          </Box>
        </motion.div>
      ),
    });
  };

  return useCallback(notify, [toast]);
}