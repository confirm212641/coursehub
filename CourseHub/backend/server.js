const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_EMAIL = "confirmtaxi@gmail.com";
const ADMIN_PASSWORD = "Notch@1188";

const rootDir = path.join(__dirname, "..");
const usersPath = path.join(rootDir, "data", "users.json");
const coursesPath = path.join(rootDir, "data", "courses.json");

const ensureJSONFile = (filePath, fallback) => {
  if (!fs.existsSync(filePath)) {
    writeJSON(filePath, fallback);
    return;
  }

  try {
    const raw = fs.readFileSync(filePath, "utf8");
    JSON.parse(raw);
  } catch {
    writeJSON(filePath, fallback);
  }
};

const readJSON = (filePath, fallback = []) => {
  ensureJSONFile(filePath, fallback);
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
};
const writeJSON = (filePath, data) => fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
const normalizeEmail = (email = "") => String(email).trim().toLowerCase();

const sanitizeUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role || "student",
});

const validatePassword = (password) => {
  if (!password || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }

  const hasNumber = /\d/.test(password);
  const hasLetter = /[A-Za-z]/.test(password);
  if (!hasNumber || !hasLetter) {
    return "Password must include at least one letter and one number.";
  }

  return null;
};

const authRequired = (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized. Please login first." });
  }
  next();
};

const adminRequired = (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized. Please login first." });
  }

  const users = readJSON(usersPath);
  const user = users.find((u) => u.id === req.session.userId);
  if (!user || (user.role || "student") !== "admin") {
    return res.status(403).json({ message: "Admin access required." });
  }

  next();
};

app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "studybridge-dev-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 24,
    },
  })
);

ensureJSONFile(usersPath, []);
ensureJSONFile(coursesPath, []);

app.get("/api/public-courses", (_req, res) => {
  const courses = readJSON(coursesPath);
  res.json({ courses });
});

app.post("/api/signup", async (req, res) => {
  const { name, email, password, confirmPassword } = req.body;
  const cleanName = String(name || "").trim();
  const cleanEmail = normalizeEmail(email);

  if (!cleanName || !cleanEmail || !password || !confirmPassword) {
    return res.status(400).json({ message: "All fields are required." });
  }

  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match." });
  }

  const validationError = validatePassword(password);
  if (validationError) {
    return res.status(400).json({ message: validationError });
  }

  const users = readJSON(usersPath, []);
  if (cleanEmail === ADMIN_EMAIL) {
    return res.status(403).json({ message: "This email is reserved for admin access." });
  }
  const existing = users.find((u) => normalizeEmail(u.email) === cleanEmail);
  if (existing) {
    return res.status(409).json({ message: "Email is already registered." });
  }

  const hash = await bcrypt.hash(password, 10);
  const user = {
    id: `u_${Date.now()}`,
    name: cleanName,
    email: cleanEmail,
    passwordHash: hash,
    role: "student",
    createdAt: new Date().toISOString(),
  };

  users.push(user);
  writeJSON(usersPath, users);

  res.status(201).json({ message: "Account created successfully! Please login to continue." });
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;
  const cleanEmail = normalizeEmail(email);

  if (!cleanEmail || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  const users = readJSON(usersPath, []);
  const user = users.find((u) => normalizeEmail(u.email) === cleanEmail);

  if (!user) {
    return res.status(401).json({ message: "Invalid email or password." });
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) {
    return res.status(401).json({ message: "Invalid email or password." });
  }

  req.session.userId = user.id;
  res.json({ message: "Login successful!", user: sanitizeUser(user) });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ message: "Logged out successfully." });
  });
});

app.get("/api/me", (req, res) => {
  if (!req.session.userId) {
    return res.status(401).json({ message: "Not logged in." });
  }

  const users = readJSON(usersPath, []);
  const user = users.find((u) => u.id === req.session.userId);

  if (!user) {
    return res.status(401).json({ message: "Session is invalid." });
  }

  res.json({ user: sanitizeUser(user) });
});

app.get("/api/courses", authRequired, (_req, res) => {
  const courses = readJSON(coursesPath, []);
  res.json({ courses });
});

app.get("/api/courses/:id", authRequired, (req, res) => {
  const courses = readJSON(coursesPath, []);
  const course = courses.find((c) => c.id === req.params.id);

  if (!course) {
    return res.status(404).json({ message: "Course not found." });
  }

  res.json({ course });
});

app.get("/api/courses/:id/link", authRequired, (req, res) => {
  const courses = readJSON(coursesPath, []);
  const course = courses.find((c) => c.id === req.params.id);

  if (!course) {
    return res.status(404).json({ message: "Course not found." });
  }

  res.json({ courseTitle: course.title, link: course.courseLink });
});

app.post("/api/admin/login", async (req, res) => {
  const { email, password } = req.body;
  const cleanEmail = normalizeEmail(email);

  if (!cleanEmail || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  if (cleanEmail !== ADMIN_EMAIL || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ message: "Invalid admin credentials." });
  }

  const users = readJSON(usersPath, []);
  let adminUser = users.find((u) => normalizeEmail(u.email) === ADMIN_EMAIL);

  if (!adminUser) {
    const adminHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    adminUser = {
      id: "admin_1",
      name: "Platform Admin",
      email: ADMIN_EMAIL,
      passwordHash: adminHash,
      role: "admin",
      createdAt: new Date().toISOString(),
    };
    users.push(adminUser);
    writeJSON(usersPath, users);
  } else if ((adminUser.role || "student") !== "admin") {
    adminUser.role = "admin";
    writeJSON(usersPath, users);
  } else if (!adminUser.passwordHash) {
    adminUser.passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    writeJSON(usersPath, users);
  }

  req.session.userId = adminUser.id;
  res.json({ message: "Admin login successful!", user: sanitizeUser(adminUser) });
});

app.get("/api/admin/courses", (_req, res) => {
  const courses = readJSON(coursesPath, []);
  res.json({ courses });
});

app.post("/api/admin/courses", (req, res) => {
  const { title, category, thumbnail, shortDescription, details, benefits, courseLink } = req.body;

  if (!title || !category || !thumbnail || !details || !courseLink) {
    return res.status(400).json({ message: "Title, category, thumbnail, details and course link are required." });
  }

  const shortLines =
    Array.isArray(shortDescription) ? shortDescription : String(shortDescription || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

  if (shortLines.length < 5) {
    return res.status(400).json({ message: "Short description must contain at least 5 lines." });
  }

  const benefitLines =
    Array.isArray(benefits) ? benefits : String(benefits || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

  const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const courses = readJSON(coursesPath, []);
  const id = `${slugBase || "course"}-${Date.now().toString().slice(-5)}`;

  const newCourse = {
    id,
    title: title.trim(),
    category: category.trim(),
    thumbnail: thumbnail.trim(),
    shortDescription: shortLines.slice(0, 8),
    details: details.trim(),
    benefits: benefitLines.length ? benefitLines : ["Practical learning path", "Clear roadmap", "Strong outcomes"],
    courseLink: courseLink.trim(),
  };

  courses.push(newCourse);
  writeJSON(coursesPath, courses);
  res.status(201).json({ message: "Course added successfully.", course: newCourse });
});

app.put("/api/admin/courses/:id", (req, res) => {
  const courses = readJSON(coursesPath, []);
  const courseIndex = courses.findIndex((c) => c.id === req.params.id);
  if (courseIndex === -1) {
    return res.status(404).json({ message: "Course not found." });
  }

  const current = courses[courseIndex];
  const merged = { ...current, ...req.body };

  const shortLines =
    Array.isArray(merged.shortDescription) ? merged.shortDescription : String(merged.shortDescription || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

  if (shortLines.length < 5) {
    return res.status(400).json({ message: "Short description must contain at least 5 lines." });
  }

  const benefitLines =
    Array.isArray(merged.benefits) ? merged.benefits : String(merged.benefits || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

  courses[courseIndex] = {
    ...current,
    ...merged,
    title: String(merged.title || "").trim(),
    category: String(merged.category || "").trim(),
    thumbnail: String(merged.thumbnail || "").trim(),
    details: String(merged.details || "").trim(),
    courseLink: String(merged.courseLink || "").trim(),
    shortDescription: shortLines.slice(0, 8),
    benefits: benefitLines.length ? benefitLines : current.benefits,
  };

  writeJSON(coursesPath, courses);
  res.json({ message: "Course updated successfully.", course: courses[courseIndex] });
});

app.delete("/api/admin/courses/:id", (req, res) => {
  const courses = readJSON(coursesPath, []);
  const nextCourses = courses.filter((c) => c.id !== req.params.id);

  if (nextCourses.length === courses.length) {
    return res.status(404).json({ message: "Course not found." });
  }

  writeJSON(coursesPath, nextCourses);
  res.json({ message: "Course deleted successfully." });
});

app.use(express.static(rootDir));

app.get("*", (_req, res) => {
  res.sendFile(path.join(rootDir, "index.html"));
});

app.listen(PORT, () => {
  console.log(`StudyBridge server is running on http://localhost:${PORT}`);
});
