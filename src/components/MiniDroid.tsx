import React from "react";
import droidyIcon from "../assets/droidy-icon.png";

interface MiniDroidProps {
  happy: boolean;
  size?: number;
}

export const MiniDroid: React.FC<MiniDroidProps> = ({ happy, size = 46 }) => {
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
    >
      <img
        src={droidyIcon}
        alt="Droidy"
        width={size}
        height={size}
        draggable={false}
        className="w-full h-full object-contain rounded-[13px] drop-shadow-[0_4px_10px_rgba(15,23,42,0.14)]"
      />
      <span
        className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white shadow-sm ${
          happy ? "bg-emerald-500" : "bg-amber-400"
        }`}
      />
    </div>
  );
};
