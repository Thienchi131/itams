// Mây trang trí trôi từ phải sang trái sau lời chào (chỉ để đẹp, không bấm được).
// Mỗi đám mây nằm trong 1 lớp rộng bằng banner, lớp đó trượt từ phải qua
// trái; delay âm để vừa mở trang đã có mây rải khắp banner.
const CLOUDS = [
  { top: "12%", size: 74, opacity: 0.9, duration: "38s", delay: "-4s" },
  { top: "52%", size: 52, opacity: 0.7, duration: "52s", delay: "-22s" },
  { top: "24%", size: 96, opacity: 0.75, duration: "64s", delay: "-40s" },
  { top: "62%", size: 64, opacity: 0.85, duration: "46s", delay: "-31s" },
];

export default function HeroClouds() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl" aria-hidden>
      {CLOUDS.map((c, i) => (
        <div
          key={i}
          className="ui-cloud absolute inset-x-0"
          style={{ top: c.top, animationDuration: c.duration, animationDelay: c.delay }}
        >
          <svg width={c.size} height={c.size * 0.55} viewBox="0 0 100 55" style={{ opacity: c.opacity, filter: "drop-shadow(0 4px 6px rgb(148 163 184 / 0.22))" }}>
            <path
              d="M22 50h58a18 18 0 0 0 1-36 24 24 0 0 0-45-6A16 16 0 0 0 14 22 14 14 0 0 0 22 50z"
              fill="white"
            />
          </svg>
        </div>
      ))}
    </div>
  );
}

