const { createLogger, format, transports } = require('winston');

const NODE_ENV = process.env.NODE_ENV;

const logger = createLogger({
  // debug+info in dev, only warn+error in production
  level: NODE_ENV === 'production' ? 'warn' : 'debug',

  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.errors({ stack: true }),
    NODE_ENV === 'production'
      ? format.json()         // structured JSON in production → PM2 captures it
      : format.combine(
          format.colorize(),
          format.printf(({ timestamp, level, message, ...meta }) => {
            const metaStr = Object.keys(meta).length
              ? `\n${JSON.stringify(meta, null, 2)}`
              : '';
            return `${timestamp} [${level}]: ${message}${metaStr}`;
          }),
        ),
  ),

  transports: [
    new transports.Console(), // PM2 captures this automatically
  ],
});

module.exports = logger;