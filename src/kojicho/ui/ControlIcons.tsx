interface IconProps {
  className?: string;
}

/** Custom Run icon supplied by the project owner. */
export function RunIcon({ className = 'h-6 w-6' }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="m17 21-1.774-4.119a2 2 0 0 0-.694-.85l-2.275-1.584a2 2 0 0 1-.74-2.317L13 8" />
      <path d="m6 21 2.429-1.62a2 2 0 0 0 .788-1.031l.442-1.325" />
      <path d="m7 12 1.16-2.32a2 2 0 0 1 1.046-.962l1.436-.575A2 2 0 0 1 11.385 8h2.174a2 2 0 0 1 1.897 1.367l.282.847a2 2 0 0 0 1.003 1.156L18 12" />
      <circle cx="14" cy="4" r="1" fill="currentColor" />
    </svg>
  );
}

/** Custom Crouch (Inactive / Standing) icon supplied by the project owner. */
export function CrouchInactiveIcon({ className = 'h-6 w-6' }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 8v6" />
      <path d="m15 21-.578-1.734A26.6 26.6 0 0 0 12 14a26.6 26.6 0 0 0-2.422 5.266L9 21" />
      <path d="M7 13s2.415-5 5-5 5 5 5 5" />
      <circle cx="12" cy="4" r="1" fill="currentColor" />
    </svg>
  );
}

/** Custom Crouch (Active / Crouching) icon supplied by the project owner. */
export function CrouchActiveIcon({ className = 'h-6 w-6' }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="15" cy="5" r="1" fill="currentColor" />
      <path d="M14 6.5 10.8 12" />
      <path d="M13 8.5c1.3 1.1 2.1 2.8 2.2 4.7" />
      <path d="m10.8 12 3.8 2.2-1.7 5.3" />
      <path d="m10.8 12 1 3.4-4 4.1" />
    </svg>
  );
}
