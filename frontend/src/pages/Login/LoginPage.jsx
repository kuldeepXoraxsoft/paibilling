import React, { useEffect, useRef, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import {
  Button,
  Checkbox,
  Flex,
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
import { FaEnvelope, FaEye, FaEyeSlash, FaLock } from "react-icons/fa";

import { useAuth } from "../../context/AuthContext";
import useNotify from "../../utils/notify";
import { MemoizedInput as Input } from "../../components/memoizedinput/memoizedinput";
import AuthLayout, {
  PRIMARY_BLUE,
  PRIMARY_BLUE_HOVER,
  inputStyles,
  primaryButtonProps,
} from "./AuthLayout";

const validate = ({ email, password }) => {
  const errors = {};

  if (!email.trim()) errors.email = "Email is required.";
  else if (!/\S+@\S+\.\S+/.test(email)) errors.email = "Enter a valid email address.";

  // Sirf required: purane users ke chhote passwords bhi login ho sakein
  if (!password) errors.password = "Password is required.";

  return errors;
};

const LoginPage = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useNotify();
  const emailRef = useRef(null);

  const [formData, setFormData] = useState({ email: "", password: "", rememberMe: false });
  const [touched, setTouched] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    emailRef.current?.focus();
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const next = { ...formData, [name]: type === "checkbox" ? checked : value };
    setFormData(next);

    if (touched[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: validate(next)[name] }));
    }
  };

  const handleBlur = (e) => {
    const { name } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    setFieldErrors((prev) => ({ ...prev, [name]: validate(formData)[name] }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const errors = validate(formData);
    setTouched({ email: true, password: true });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setIsLoading(true);
    try {
      await login(formData.email.trim(), formData.password, formData.rememberMe);
      toast({ title: "Login successful", status: "success", duration: 3000, isClosable: true });
      navigate("/");
    } catch (error) {
      toast({
        title: "Login failed",
        description: error.message || "Network Error",
        status: "error",
        duration: 5000,
        isClosable: true,
      });
      setIsLoading(false);
    }
  };

  const emailError = touched.email && !!fieldErrors.email;
  const passwordError = touched.password && !!fieldErrors.password;

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to access your Cyvora billing workspace."
    >
      <form onSubmit={handleSubmit} noValidate>
        <VStack spacing={5} align="stretch">
          {/* Email */}
          <FormControl isRequired isInvalid={emailError}>
            <FormLabel mb={2} fontSize="sm" fontWeight="500" color={PRIMARY_BLUE}>
              Email address
            </FormLabel>
            <InputGroup>
              <Icon
                as={FaEnvelope}
                position="absolute"
                left="14px"
                top="50%"
                transform="translateY(-50%)"
                zIndex={2}
                boxSize={4}
                color={formData.email ? PRIMARY_BLUE : "gray.400"}
                pointerEvents="none"
              />
              <Input
                ref={emailRef}
                name="email"
                type="email"
                value={formData.email}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="you@company.com"
                autoComplete="email"
                pl="40px"
                pr="12px"
                {...inputStyles(emailError)}
              />
            </InputGroup>
            <FormErrorMessage mt={1.5} fontSize="xs">
              {fieldErrors.email}
            </FormErrorMessage>
          </FormControl>

          {/* Password */}
          <FormControl isRequired isInvalid={passwordError}>
            <FormLabel mb={2} fontSize="sm" fontWeight="500" color={PRIMARY_BLUE}>
              Password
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
                name="password"
                type={showPassword ? "text" : "password"}
                value={formData.password}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Enter your password"
                autoComplete="current-password"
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

          {/* Remember / Forgot */}
          <Flex align="center" justify="space-between">
            <Checkbox
              name="rememberMe"
              isChecked={formData.rememberMe}
              onChange={handleChange}
              colorScheme="blue"
            >
              <Text fontSize="sm" color="gray.600">
                Remember me
              </Text>
            </Checkbox>
            <Link
              as={RouterLink}
              to="/forgot-password"
              fontSize="sm"
              fontWeight="500"
              color={PRIMARY_BLUE}
              _hover={{ color: PRIMARY_BLUE_HOVER, textDecoration: "underline" }}
            >
              Forgot password?
            </Link>
          </Flex>

          <Button
            type="submit"
            {...primaryButtonProps}
            isLoading={isLoading}
            isDisabled={isLoading}
            loadingText="Signing in..."
          >
            Sign in
          </Button>
        </VStack>
      </form>
    </AuthLayout>
  );
};

export default LoginPage;