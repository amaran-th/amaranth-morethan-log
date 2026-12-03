import styled from "@emotion/styled"
import Image from "next/image"
import React from "react"
import { CONFIG } from "site.config"
import useLang from "src/hooks/useLang"
import { profileText } from "src/libs/i18n"
import { Emoji } from "src/components/Emoji"
import ContactCard from "./ContactCard"

type Props = {}

const ProfileCard: React.FC<Props> = () => {
  const profile = profileText(useLang())
  return (
    <StyledWrapper>
      <div className="title">
        <Emoji>💻</Emoji>Profile
      </div>
      <div className="content">
        <div className="top rounded-md">
          <Image src={CONFIG.profile.image} fill alt="" className="rounded" />
        </div>
        <div className="mid">
          <div className="name">{CONFIG.profile.name}</div>
          <div className="role">{profile.role}</div>
          <div className="bio">{profile.bio}</div>
        </div>
        <ContactCard />
      </div>
    </StyledWrapper>
  )
}

export default ProfileCard

const StyledWrapper = styled.div`
  > .title {
    padding: 0.25rem;
    margin-bottom: 0.75rem;
  }
  > .content {
    margin-bottom: 2.25rem;
    border-radius: 1rem;
    width: 100%;
    background-color: ${({ theme }) =>
      theme.scheme === "light" ? "white" : theme.colors.gray4};
    @media (min-width: 768px) {
      padding: 1rem;
    }
    @media (min-width: 1024px) {
      padding: 1rem;
    }
    .top {
      position: relative;
      width: 100%;
      &:after {
        content: "";
        display: block;
        padding-bottom: 100%;
      }
    }
    .mid {
      display: flex;
      padding: 0.5rem;
      flex-direction: column;
      align-items: center;
      text-align: center;
      .name {
        font-size: 1.25rem;
        line-height: 1.75rem;
        font-style: italic;
        font-weight: 700;
      }
      .role {
        margin-bottom: 1rem;
        font-size: 0.875rem;
        line-height: 1.25rem;
        color: ${({ theme }) => theme.colors.gray11};
      }
      .bio {
        font-size: 1rem;
        line-height: 1.25rem;
        word-break: keep-all;
      }
    }
  }
`
