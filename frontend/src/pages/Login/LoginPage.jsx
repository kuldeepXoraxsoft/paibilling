import React, { useEffect, useRef, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { Button, Checkbox, Flex, Link, Text, VStack } from "@chakra-ui/react";
import { FaEnvelope } from "react-icons/fa";

import { useAuth } from "../../context/AuthContext";
import { useBranding } from "../../context/BrandingContext";
import useNotify from "../../utils/notify";
import AuthLayout, {
  AuthField,
  PasswordField,
  PRIMARY_BLUE,
  PRIMARY_BLUE_HOVER,
  primaryButtonProps,
} from "./AuthLayout";

const validate = ({ email, password }) => {
  const errors = {};
  if (!email.trim()) errors.email = "Email is required.";
  else if (!/\S+@\S+\.\S+/.test(email)) errors.email = "Enter a valid email address.";
  if (!password) errors.password = "Password is required.";
  return errors;
};

const LoginPage = () => {
  const { login } = useAuth();
  const { branding } = useBranding();
  const navigate = useNavigate();
  const toast = useNotify();
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  const [formData, setFormData] = useState({ email: "", password: "", rememberMe: false });
  const [touched, setTouched] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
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

    if (errors.email) return emailRef.current?.focus();
    if (errors.password) return passwordRef.current?.focus();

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
      // Wrong password: select it so the user can retype immediately
      passwordRef.current?.select?.();
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle={`Sign in to access your ${branding.companyName || ""} billing workspace.`}
    >
      <form onSubmit={handleSubmit} noValidate>
        <VStack spacing={5} align="stretch">
          <AuthField
            ref={emailRef}
            label="Email address"
            icon={FaEnvelope}
            name="email"
            type="email"
            value={formData.email}
            onChange={handleChange}
            onBlur={handleBlur}
            placeholder="you@company.com"
            autoComplete="username"
            error={fieldErrors.email}
            touched={touched.email}
          />

          <PasswordField
            ref={passwordRef}
            label="Password"
            name="password"
            value={formData.password}
            onChange={handleChange}
            onBlur={handleBlur}
            placeholder="Enter your password"
            autoComplete="current-password"
            error={fieldErrors.password}
            touched={touched.password}
          />

          <Flex align="center" justify="space-between">
            <Checkbox name="rememberMe" isChecked={formData.rememberMe} onChange={handleChange} colorScheme="blue">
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