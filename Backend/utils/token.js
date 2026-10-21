const jwt = require('jsonwebtoken');

const ACCESS_TOKEN_SECRET = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
const REFRESH_TOKEN_SECRET = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;

const buildTokenPayload = (user) => ({
  id: user.id,
  email: user.email,
  role: user.role,
  firstName: user.first_name,
  lastName: user.last_name,
  tv: Number(user.tokenVersion || 0),
});

const signAccessToken = (user) =>
  jwt.sign(buildTokenPayload(user), ACCESS_TOKEN_SECRET, { expiresIn: '2h' });

const signRefreshToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      type: 'refresh',
      tv: Number(user.tokenVersion || 0),
    },
    REFRESH_TOKEN_SECRET,
    { expiresIn: '7d' }
  );

const verifyRefreshToken = (token) => jwt.verify(token, REFRESH_TOKEN_SECRET);

module.exports = {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
};