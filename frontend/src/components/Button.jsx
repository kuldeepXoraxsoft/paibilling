import { Button } from "@chakra-ui/react";

export default function ActionButton({
  children,
  leftIcon,
  onClick,
  disabled = false,
  loading = false,
  loadingText,
  minW = "100px",
  color = "green",
  ...props
}) {
  return (
    <Button
      minW={minW}
      size="sm"
      border="1px solid"
      borderColor={`${color}.500`}
      bg={`${color}.100`}
      _hover={{
        bg: `${color}.200`,
      }}
      borderRadius="8px"
      color={`${color}.700`}
      fontWeight={600}
      leftIcon={loading ? undefined : leftIcon}
      onClick={onClick}
      isDisabled={disabled || loading}
      isLoading={loading}
      loadingText={loadingText}
      {...props}
    >
      {children}
    </Button>
  );
}