const bcrypt = require('bcryptjs');
const User = require('../models/User');
const logger = require('../utils/logger');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} = require('../utils/token');
const crypto = require('crypto');
const { Op } = require('sequelize');
const emailService = require('../services/EmailService'); // apna actual path rakhna

const RESET_TOKEN_TTL_MINUTES = 30;

const hashResetToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const formatUser = (user) => ({
  id: user.id,
  email: user.email,
  role: user.role,
  firstName: user.first_name,
  lastName: user.last_name,
});

// POST /login
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ where: { email } });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.hashedpassword);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    res.json({
      accessToken: signAccessToken(user),
      refreshToken: signRefreshToken(user),
      user: formatUser(user),
    });
  } catch (error) {
    logger.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

// POST /refresh
exports.refresh = async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token is required' });
    }

    const decoded = verifyRefreshToken(refreshToken);

    if (decoded.type !== 'refresh') {
      return res.status(401).json({ error: 'Invalid token type' });
    }

    const user = await User.findByPk(decoded.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (Number(decoded.tv) !== Number(user.tokenVersion || 0)) {
      return res
        .status(401)
        .json({ error: 'Refresh token has been revoked, please login again' });
    }

    res.json({
      accessToken: signAccessToken(user),
      refreshToken: signRefreshToken(user),
      user: formatUser(user),
    });
  } catch (error) {
    logger.error('Refresh token error:', error);
    if (error.name === 'TokenExpiredError') {
      return res
        .status(401)
        .json({ error: 'Refresh token expired, please login again' });
    }
    res.status(401).json({ error: 'Invalid refresh token' });
  }
};

// POST /logout
exports.logout = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Revoke all currently issued access/refresh tokens for this user.
    await user.increment('tokenVersion', { by: 1 });

    return res.json({ message: 'Logged out successfully' });
  } catch (error) {
    logger.error('Logout error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
};

// POST /change-password
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const userId = req.user.id;

    if (!currentPassword || !newPassword) {
      return res
        .status(400)
        .json({ error: 'Current and new passwords are required' });
    }

    if (newPassword.length < 8) {
      return res
        .status(400)
        .json({ error: 'New password must be at least 8 characters' });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.hashedpassword);
    if (!isMatch) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const isSamePassword = await bcrypt.compare(newPassword, user.hashedpassword);
    if (isSamePassword) {
      return res
        .status(400)
        .json({ error: 'New password must be different from current password' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    // Update password and revoke all existing sessions/tokens.
    await user.update({ hashedpassword: hashedPassword });
    await user.increment('tokenVersion', { by: 1 });

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    logger.error('Change password error:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

// POST /forgot-password
exports.forgotPassword = async (req, res) => {
  // Hamesha same response, taaki koi email enumeration na kar sake
  const genericResponse = {
    message: 'If an account exists with this email, a password reset link has been sent.',
  };

  try {
    const email = String(req.body.email || '').trim();

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const user = await User.findOne({ where: { email } });

    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');

      await user.update({
        passwordResetToken: hashResetToken(rawToken),
        passwordResetExpires: new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000),
      });

      const baseUrl = (
        process.env.BASE_API_URL
      ).replace(/\/+$/, '');

      const resetUrl = `${baseUrl}/reset-password?token=${rawToken}`;

      // await nahi kiya, taaki response time se pata na chale ki user exist karta hai ya nahi
      emailService
        .sendPasswordResetEmail(user, resetUrl, RESET_TOKEN_TTL_MINUTES)
        .catch((err) => logger.error('Password reset email failed:', err));
    }

    return res.json(genericResponse);
  } catch (error) {
    logger.error('Forgot password error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
};

// POST /reset-password
exports.resetPassword = async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Token and new password are required' });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    }

    const user = await User.findOne({
      where: {
        passwordResetToken: hashResetToken(String(token)),
        passwordResetExpires: { [Op.gt]: new Date() },
      },
    });

    if (!user) {
      return res.status(400).json({ error: 'Reset link is invalid or has expired' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    // Password update + token clear (single use) + purane sessions revoke
    await user.update({
      hashedpassword: hashedPassword,
      passwordResetToken: null,
      passwordResetExpires: null,
    });
    await user.increment('tokenVersion', { by: 1 });

    return res.json({ message: 'Password has been reset successfully' });
  } catch (error) {
    logger.error('Reset password error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
};