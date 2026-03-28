const API_BASE = "/api";
let cachedCourses = [];
let activeCourseLink = "";
const page = document.body.dataset.page;

const parseError = async (response) => {
  try {
    const data = await response.json();
    return data.message || "Something went wrong.";
  } catch {
    return "Something went wrong.";
  }
};

const setMessage = (id, text, isError = false) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.classList.remove("success", "error");
  el.classList.add(isError ? "error" : "success");
};

const fetchJSON = async (url, options = {}) => {
  const response = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!response.ok) throw new Error(await parseError(response));
  return response.json();
};

const getQueryValue = (key) => new URLSearchParams(window.location.search).get(key);

const getCurrentUser = async () => {
  try {
    const data = await fetchJSON(`${API_BASE}/me`);
    return data.user;
  } catch {
    return null;
  }
};

const requireAuth = async () => {
  const user = await getCurrentUser();
  if (!user) {
    const next = encodeURIComponent(window.location.pathname.split("/").pop() + window.location.search);
    window.location.href = `login.html?next=${next}`;
    return null;
  }
  return user;
};

const authLinks = () => {
  const logoutBtn = document.getElementById("logoutBtn");
  if (!logoutBtn) return;
  logoutBtn.addEventListener("click", async () => {
    await fetch(`${API_BASE}/logout`, { method: "POST", credentials: "include" });
    window.location.href = "login.html";
  });
};

const toggleAuthNav = async () => {
  const user = await getCurrentUser();
  const loggedIn = !!user;

  document.querySelectorAll('[data-auth="logged-in"]').forEach((el) => el.classList.toggle("hidden", !loggedIn));
  document.querySelectorAll('[data-auth="logged-out"]').forEach((el) => el.classList.toggle("hidden", loggedIn));

  const isAdmin = !!(user && (user.role || "student") === "admin");
  document.querySelectorAll('[data-role="admin"]').forEach((el) => el.classList.toggle("hidden", !isAdmin));
  return user;
};

const courseCardTemplate = (course) => {
  const shortLines = course.shortDescription.slice(0, 5);
  return `
    <article class="course-card">
      <img src="${course.thumbnail}" alt="${course.title}" />
      <div class="course-body">
        <h3>${course.title}</h3>
        <span class="category">${course.category}</span>
        <h4>About</h4>
        <p class="desc">${shortLines.map((line) => `• ${line}`).join("<br>")}</p>
        <a class="btn btn-small" href="course-details.html?id=${course.id}">View Course</a>
      </div>
    </article>
  `;
};

const loadFeaturedCourses = async () => {
  const container = document.getElementById("featuredCourses");
  if (!container) return;

  const user = await getCurrentUser();
  if (!user) {
    container.innerHTML = `<p class="status error">Please login to view courses.</p>`;
    return;
  }

  const data = await fetchJSON(`${API_BASE}/courses`);
  container.innerHTML = data.courses.slice(0, 4).map(courseCardTemplate).join("");
};

const loadCourses = async () => {
  if (!(await requireAuth())) return;

  const data = await fetchJSON(`${API_BASE}/courses`);
  cachedCourses = data.courses;

  const filterEl = document.getElementById("categoryFilter");
  const categories = [...new Set(cachedCourses.map((c) => c.category))];
  categories.forEach((category) => {
    const opt = document.createElement("option");
    opt.value = category;
    opt.textContent = category;
    filterEl.appendChild(opt);
  });

  const render = () => {
    const search = (document.getElementById("searchInput").value || "").toLowerCase();
    const category = filterEl.value;

    const filtered = cachedCourses.filter((course) => {
      const matchesSearch = course.title.toLowerCase().includes(search) || course.shortDescription.join(" ").toLowerCase().includes(search);
      const matchesCategory = category === "all" || course.category === category;
      return matchesSearch && matchesCategory;
    });

    document.getElementById("coursesGrid").innerHTML = filtered.map(courseCardTemplate).join("");
  };

  document.getElementById("searchInput").addEventListener("input", render);
  filterEl.addEventListener("change", render);
  render();
};

const loadCourseDetails = async () => {
  if (!(await requireAuth())) return;
  const id = getQueryValue("id");
  if (!id) return (window.location.href = "courses.html");

  const data = await fetchJSON(`${API_BASE}/courses/${id}`);
  const c = data.course;

  const detailsEl = document.getElementById("courseDetails");
  detailsEl.innerHTML = `
    <div class="details-layout">
      <img src="${c.thumbnail}" alt="${c.title}" />
      <div class="details-text">
        <h1>${c.title}</h1>
        <span class="category">${c.category}</span>
        <p>${c.details}</p>
        <h3>Benefits</h3>
        <ul class="benefits">${c.benefits.map((b) => `<li>${b}</li>`).join("")}</ul>
        <a class="btn" href="link-page.html?id=${c.id}">Get Course Link</a>
      </div>
    </div>
  `;
};

const loadLinkPage = async () => {
  if (!(await requireAuth())) return;
  const id = getQueryValue("id");
  if (!id) return (window.location.href = "courses.html");

  const data = await fetchJSON(`${API_BASE}/courses/${id}/link`);
  document.getElementById("linkTitle").textContent = `${data.courseTitle} Link`;
  activeCourseLink = data.link;

  document.getElementById("copyLinkBtn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(activeCourseLink);
      setMessage("copyStatus", "Link copied successfully!");
    } catch {
      setMessage("copyStatus", "Could not copy automatically. Copy this: " + activeCourseLink, true);
    }
  });
};

const setupSignup = () => {
  const form = document.getElementById("signupForm");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = {
      name: fd.get("name")?.toString().trim(),
      email: fd.get("email")?.toString().trim().toLowerCase(),
      password: fd.get("password")?.toString(),
      confirmPassword: fd.get("confirmPassword")?.toString(),
    };

    if (!payload.name || !payload.email || !payload.password || !payload.confirmPassword) {
      return setMessage("signupMessage", "Please fill all fields.", true);
    }
    if (payload.password.length < 8 || !/[A-Za-z]/.test(payload.password) || !/\d/.test(payload.password)) {
      return setMessage("signupMessage", "Password must be 8+ chars with letter and number.", true);
    }
    if (payload.password !== payload.confirmPassword) {
      return setMessage("signupMessage", "Passwords do not match.", true);
    }

    try {
      const data = await fetchJSON(`${API_BASE}/signup`, { method: "POST", body: JSON.stringify(payload) });
      setMessage("signupMessage", data.message);
      setTimeout(() => {
        window.location.href = "login.html?registered=1";
      }, 700);
    } catch (err) {
      setMessage("signupMessage", err.message, true);
    }
  });
};

const setupLogin = () => {
  const form = document.getElementById("loginForm");
  if (!form) return;

  if (getQueryValue("registered") === "1") {
    setMessage("loginMessage", "Account created. Please login.");
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = {
      email: fd.get("email")?.toString().trim().toLowerCase(),
      password: fd.get("password")?.toString(),
    };

    if (!payload.email || !payload.password) {
      return setMessage("loginMessage", "Email and password are required.", true);
    }

    try {
      await fetchJSON(`${API_BASE}/login`, { method: "POST", body: JSON.stringify(payload) });
      setMessage("loginMessage", "Login successful!");
      const next = getQueryValue("next");
      setTimeout(() => {
        window.location.href = next || "courses.html";
      }, 600);
    } catch (err) {
      setMessage("loginMessage", err.message, true);
    }
  });
};

const adminRowTemplate = (course) => `
  <tr>
    <td>${course.title}</td>
    <td>${course.category}</td>
    <td><a href="${course.courseLink}" target="_blank" rel="noopener noreferrer">Open link</a></td>
    <td class="table-actions">
      <button class="btn btn-small" data-edit-id="${course.id}">Edit</button>
      <button class="btn btn-small btn-ghost" data-delete-id="${course.id}">Delete</button>
    </td>
  </tr>
`;

const fillCourseForm = (course) => {
  const form = document.getElementById("adminCourseForm");
  if (!form) return;
  form.elements.courseId.value = course.id;
  form.elements.title.value = course.title;
  form.elements.category.value = course.category;
  form.elements.thumbnail.value = course.thumbnail;
  form.elements.shortDescription.value = course.shortDescription.join("\n");
  form.elements.details.value = course.details;
  form.elements.benefits.value = course.benefits.join("\n");
  form.elements.courseLink.value = course.courseLink;
};

const clearCourseForm = () => {
  const form = document.getElementById("adminCourseForm");
  if (!form) return;
  form.reset();
  form.elements.courseId.value = "";
};

const loadAdminCourses = async () => {
  const data = await fetchJSON(`${API_BASE}/admin/courses`);
  cachedCourses = data.courses;
  const tbody = document.getElementById("adminCoursesTableBody");
  tbody.innerHTML = cachedCourses.map(adminRowTemplate).join("");

  tbody.querySelectorAll("[data-edit-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const course = cachedCourses.find((c) => c.id === btn.dataset.editId);
      if (course) fillCourseForm(course);
    });
  });

  tbody.querySelectorAll("[data-delete-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!window.confirm("Delete this course?")) return;
      try {
        await fetchJSON(`${API_BASE}/admin/courses/${btn.dataset.deleteId}`, { method: "DELETE" });
        clearCourseForm();
        await loadAdminCourses();
      } catch (err) {
        setMessage("adminStatus", err.message, true);
      }
    });
  });
};

const setupAdmin = async () => {
  const form = document.getElementById("adminCourseForm");
  if (!form) return;

  document.getElementById("cancelEditBtn").addEventListener("click", clearCourseForm);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const id = fd.get("courseId")?.toString();
    const payload = {
      title: fd.get("title")?.toString().trim(),
      category: fd.get("category")?.toString().trim(),
      thumbnail: fd.get("thumbnail")?.toString().trim(),
      shortDescription: fd.get("shortDescription")?.toString().split("\n").map((x) => x.trim()).filter(Boolean),
      details: fd.get("details")?.toString().trim(),
      benefits: fd.get("benefits")?.toString().split("\n").map((x) => x.trim()).filter(Boolean),
      courseLink: fd.get("courseLink")?.toString().trim(),
    };

    try {
      if (id) {
        await fetchJSON(`${API_BASE}/admin/courses/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        await fetchJSON(`${API_BASE}/admin/courses`, { method: "POST", body: JSON.stringify(payload) });
      }
      clearCourseForm();
      await loadAdminCourses();
    } catch (err) {
      setMessage("adminStatus", err.message, true);
    }
  });
  await loadAdminCourses();
};

const boot = async () => {
  authLinks();
  const user = await toggleAuthNav();

  if (user && ["login", "signup"].includes(page)) {
    window.location.href = "courses.html";
    return;
  }

  if (page === "home") await loadFeaturedCourses();
  if (page === "signup") setupSignup();
  if (page === "login") setupLogin();
  if (page === "courses") await loadCourses();
  if (page === "details") await loadCourseDetails();
  if (page === "link") await loadLinkPage();
  if (page === "admin") await setupAdmin();
};

boot().catch((err) => {
  console.error("App boot failed", err);
});
