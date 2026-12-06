import logo from "./assets/devops-mark.png";

export default function Brand({ href = "index.html", className = "brand" }) {
  return (
    <a className={className} href={href} aria-label="DevOps Learning Portal home">
      <img className="brand-logo" src={logo} alt="DevOps infinity logo" />
      <span className="brand-name">DevOps Learning Portal</span>
    </a>
  );
}
