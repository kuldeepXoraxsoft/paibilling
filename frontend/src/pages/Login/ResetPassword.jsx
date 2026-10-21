import React, { useEffect, useRef, useState } from "react";
import {
  Link as RouterLink,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  Box,
  Button,
  FormControl,
  FormErrorMessage,
  FormLabel,
  Icon,
  InputGroup,
  InputRightElement,
  Link,
  Text,
  VStack,
} from "@chakra-ui/react";
import { FaArrowLeft, FaEye, FaEyeSlash, FaLock } from "react-icons/fa";

import { MemoizedInput as Input } from "../../components/memoizedinput/memoizedinput";
import useNotify from "../../utils/notify";
import { resetPassword } from "../../utils/api/auth";
import AuthLayout, {
  PRIMARY_BLUE,
  PRIMARY_BLUE_HOVER,
  inputStyles,
  primaryButtonProps,
} from "./AuthLayout";

const MIN_LENGTH = 8; // backend bhi 8 hi maangta hai

const validate = ({ password, confirm }) => {
  const errors = {};

  if (!password) {
    errors.password = "Password is required.";
  } else if (password.length < MIN_LENGTH) {
    errors.password = `Password must be at least ${MIN_LENGTH} characters.`;
  }

  if (!confirm) {
    errors.confirm = "Please confirm your password.";
  } else if (password !== confirm) {
    errors.confirm = "Passwords do not match.";
  }

  return errors;
};

const BackToLogin = () => (
  <Link
    as={RouterLink}
    to="/login"
    display="inline-flex"
    alignItems="center"
    justifyContent="center"
    gap={2}
    fontSize="sm"
    fontWeight="500"
    color={PRIMARY_BLUE}
    _hover={{ color: PRIMARY_BLUE_HOVER, textDecoration: "underline" }}
  >
    <Icon as={FaArrowLeft} boxSize={3} /> Back to sign in
  </Link>
);

const ResetPassword = () => {
  const navigate = useNavigate();
  const toast = useNotify();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");

  const passwordRef = useRef(null);

  const [formData, setFormData] = useState({ password: "", confirm: "" });
  const [touched, setTouched] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [linkInvalid, setLinkInvalid] = useState(false);

  useEffect(() => {
    passwordRef.current?.focus();
  }, []);

  // Success ke baad login page pe bhej do
  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => navigate("/login", { replace: true }), 2500);
    return () => clearTimeout(timer);
  }, [done, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    const next = { ...formData, [name]: value };
    setFormData(next);

    if (touched[name]) {
      const errors = validate(next);
      setFieldErrors((prev) => ({ ...prev, [name]: errors[name] }));
    }
    // password badalne pe confirm ka error bhi refresh ho
    if (name === "password" && touched.confirm) {
      const errors = validate(next);
      setFieldErrors((prev) => ({ ...prev, confirm: errors.confirm }));
    }
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    const errors = validate(formData);
    setFieldErrors((prev) => ({ ...prev, [name]: errors[name] }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const errors = validate(formData);
    setTouched({ password: true, confirm: true });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsLoading(true);
    try {
      await resetPassword(token, formData.password);

      toast({
        title: "Password updated",
        description: "You can now sign in with your new password.",
        status: "success",
        duration: 4000,
        isClosable: true,
      });
      setDone(true);
    } catch (err) {
      // 400 = token invalid / expired / already used
      if (err.status === 400 && /invalid|expired/i.test(err.message)) {
        setLinkInvalid(true);
      } else {
        toast({
          title: "Could not reset password",
          description: err.message || "Network Error",
          status: "error",
          duration: 5000,
          isClosable: true,
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  /* ---------- Missing / invalid / expired link ---------- */
  if (!token || linkInvalid) {
    return (
      <AuthLayout
        title="Link expired or invalid"
        subtitle="This password reset link is invalid, expired or has already been used."
      >
        <VStack spacing={5} align="stretch">
          <Button as={RouterLink} to="/forgot-password" {...primaryButtonProps}>
            Request a new link
          </Button>
          <Box textAlign="center">
            <BackToLogin />
          </Box>
        </VStack>
      </AuthLayout>
    );
  }

  /* ---------- Success ---------- */
  if (done) {
    return (
      <AuthLayout
        title="Password updated"
        subtitle="You can now sign in with your new password."
      >
        <VStack spacing={5} align="stretch">
          <Box
            bg="green.50"
            border="1px solid"
            borderColor="green.200"
            borderRadius="lg"
            p={3}
          >
            <Text fontSize="sm" color="green.700">
              Redirecting you to the sign in page...
            </Text>
          </Box>
          <Button as={RouterLink} to="/login" {...primaryButtonProps}>
            Go to sign in
          </Button>
        </VStack>
      </AuthLayout>
    );
  }

  /* ---------- Form ---------- */
  const passwordError = touched.password && !!fieldErrors.password;
  const confirmError = touched.confirm && !!fieldErrors.confirm;

  return (
    <AuthLayout
      title="Set a new password"
      subtitle="Choose a strong password you haven't used before."
    >
      <form onSubmit={handleSubmit} noValidate>
        <VStack spacing={5} align="stretch">
          {/* New password */}
          <FormControl isRequired isInvalid={passwordError}>
            <FormLabel mb={2} fontSize="sm" fontWeight="500" color={PRIMARY_BLUE}>
              New password
            </FormLabel>

            <InputGroup>
              <Icon
                as={FaLock}
                position="absolute"
                left="14px"
                top="50%"
                transform="translateY(-50%)"
                zIndex={2}
                boxSize={4}
                color={formData.password ? PRIMARY_BLUE : "gray.400"}
                pointerEvents="none"
              />
              <Input
                ref={passwordRef}
                name="password"
                type={showPassword ? "text" : "password"}
                value={formData.password}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                pl="40px"
                pr="44px"
                {...inputStyles(passwordError)}
              />
              <InputRightElement h="44px" width="44px">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((v) => !v)}
                  color="gray.400"
                  _hover={{ bg: "transparent", color: PRIMARY_BLUE }}
                  _active={{ bg: "transparent" }}
                >
                  <Icon as={showPassword ? FaEyeSlash : FaEye} boxSize={4} />
                </Button>
              </InputRightElement>
            </InputGroup>

            <FormErrorMessage mt={1.5} fontSize="xs">
              {fieldErrors.password}
            </FormErrorMessage>
          </FormControl>

          {/* Confirm password */}
          <FormControl isRequired isInvalid={confirmError}>
            <FormLabel mb={2} fontSize="sm" fontWeight="500" color={PRIMARY_BLUE}>
              Confirm password
            </FormLabel>

            <InputGroup>
              <Icon
                as={FaLock}
                position="absolute"
                left="14px"
                top="50%"
                transform="translateY(-50%)"
                zIndex={2}
                boxSize={4}
                color={formData.confirm ? PRIMARY_BLUE : "gray.400"}
                pointerEvents="none"
              />
              <Input
                name="confirm"
                type={showPassword ? "text" : "password"}
                value={formData.confirm}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Re-enter your new password"
                autoComplete="new-password"
                pl="40px"
                pr="12px"
                {...inputStyles(confirmError)}
              />
            </InputGroup>

            <FormErrorMessage mt={1.5} fontSize="xs">
              {fieldErrors.confirm}
            </FormErrorMessage>
          </FormControl>

          <Button
            type="submit"
            {...primaryButtonProps}
            isLoading={isLoading}
            isDisabled={isLoading}
            loadingText="Updating..."
          >
            Reset password
          </Button>

          <Box textAlign="center">
            <BackToLogin />
          </Box>
        </VStack>
      </form>
    </AuthLayout>
  );
};

export default ResetPassword;