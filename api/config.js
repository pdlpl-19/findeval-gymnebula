module.exports = {
  JWT_SECRET: process.env.JWT_SECRET,
  DB: {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME
  },
  PUERTO: Number(process.env.PORT || 3000)
};
