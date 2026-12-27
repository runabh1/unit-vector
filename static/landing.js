/* UnitVector Landing Page — Lottie Motion Graphics, 3D Hero Tilt & Scroll Reveals */

(function () {
  const reveals = document.querySelectorAll(".reveal");
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          io.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );
  reveals.forEach((el) => io.observe(el));
  document.querySelectorAll(".hero .reveal").forEach((el) => el.classList.add("visible"));

  // Subtle interactive 3D tilt on Hero Showcase
  const tiltCard = document.getElementById("heroTiltCard");
  if (tiltCard) {
    tiltCard.addEventListener("mousemove", (e) => {
      const r = tiltCard.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      tiltCard.style.transform = `rotateX(${(-ny * 6).toFixed(2)}deg) rotateY(${(nx * 8).toFixed(2)}deg)`;
    });
    tiltCard.addEventListener("mouseleave", () => {
      tiltCard.style.transform = "rotateX(0deg) rotateY(0deg)";
    });
  }

  // Load real downloaded Lottie JSON animation via local lottie.min.js
  if (window.lottie) {
    const heroBox = document.getElementById("lottieHeroBox");
    if (heroBox) {
      window.lottie.loadAnimation({
        container: heroBox,
        renderer: "svg",
        loop: true,
        autoplay: true,
        path: "/static/assets/hero_analytics.json",
      });
    }

    const cardBox = document.getElementById("lottieCardBox");
    if (cardBox) {
      window.lottie.loadAnimation({
        container: cardBox,
        renderer: "svg",
        loop: true,
        autoplay: true,
        path: "/static/assets/hero_analytics.json",
      });
    }
  }
})();
