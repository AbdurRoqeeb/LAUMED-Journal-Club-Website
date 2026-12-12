import React from 'react';
import { MEMBERSHIP_INFO } from '../data/clubData';
import { MembershipForm } from '../components/MembershipForm';
import { useMembershipOpen } from '../lib/membership';
import { Award } from 'lucide-react';
import { RevealBlock } from '../components/RevealBlock';

export const MembershipView: React.FC = () => {
  const open = useMembershipOpen();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-16">
      <div className="border-b border-[#ea580c]/20 pb-6 space-y-2">
        <span className="text-xs font-mono uppercase tracking-widest text-[#ea580c] font-semibold">
          Student Research Society Induction
        </span>
        <h1 className="text-3xl sm:text-5xl font-serif font-bold text-white">
          Join <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#fed7aa] via-[#f97316] to-[#ea580c]">LAUMED</span> Journal Club
        </h1>
        <p className="text-xs sm:text-sm text-[#d6cebe] max-w-2xl leading-relaxed">
          Become part of a dedicated community of clinical researchers, critical appraisers, and student editors transforming medical inquiry at LAUTECH.
        </p>
      </div>

      {open === false && (
        <div className="initial-card p-6 sm:p-8 bg-[#1E0C08] border border-[#ea580c]/60 space-y-2">
          <div className="flex items-center gap-2 text-xs font-mono text-[#ea580c] font-bold uppercase tracking-wider">
            <Award className="w-4 h-4" />
            <span>Membership Enrollment Notice</span>
          </div>
          <p className="text-xs sm:text-sm text-white leading-relaxed">
            {MEMBERSHIP_INFO.noteOnLaunchConference}
          </p>
        </div>
      )}

      <section className="cv-auto space-y-6">
        <div className="border-b border-[#ea580c]/20 pb-4">
          <span className="text-xs font-mono uppercase tracking-widest text-[#fb923c] font-semibold">
            Member Privileges
          </span>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-white mt-1">
            Membership Benefits
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {MEMBERSHIP_INFO.benefits.map((benefit, i) => (
            <RevealBlock key={i}>
              <div className="initial-card p-6 h-full space-y-3">
                <div className="w-8 h-8 rounded-xl bg-[#1e0e06] border border-[#ea580c] text-[#fb923c] text-xs font-mono font-bold flex items-center justify-center">
                  0{i + 1}
                </div>
                <h3 className="text-base font-serif font-bold text-white">
                  {benefit.title}
                </h3>
                <p className="text-xs text-[#d6cebe] leading-relaxed">
                  {benefit.desc}
                </p>
              </div>
            </RevealBlock>
          ))}
        </div>
      </section>

      <section className="cv-auto space-y-6">
        <div className="border-b border-[#ea580c]/20 pb-4">
          <span className="text-xs font-mono uppercase tracking-widest text-[#fb923c] font-semibold">
            Induction Process
          </span>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-white mt-1">
            How to Join
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {MEMBERSHIP_INFO.howToJoin.map((step, idx) => (
            <RevealBlock key={idx}>
              <div className="initial-card p-5 h-full space-y-2 bg-[#2A120B]">
                <span className="text-[10px] font-mono text-[#fb923c] font-bold">STAGE 0{idx + 1}</span>
                <p className="text-xs text-white leading-relaxed font-medium">
                  {step.replace(/^Step 0\d:\s*/, '')}
                </p>
              </div>
            </RevealBlock>
          ))}
        </div>
      </section>

      <div className="cv-auto initial-card p-6 sm:p-10 space-y-6 max-w-2xl mx-auto border-2 border-[#ea580c]/30">
        <div className="border-b border-[#ea580c]/20 pb-4 text-center space-y-1">
          <span className="text-xs font-mono uppercase tracking-widest text-[#ea580c] font-semibold">
            Official Application Form
          </span>
          <h3 className="text-2xl font-serif font-bold text-white">
            Online Membership Intake
          </h3>
          <p className="text-xs text-[#a89f91]">
            Open to all LAUTECH medical students, residents, and healthcare scholars.
          </p>
        </div>
        <MembershipForm />
      </div>
    </div>
  );
};