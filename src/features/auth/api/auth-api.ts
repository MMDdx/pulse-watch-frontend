import { api } from "@/lib/api-client";
import type { LoginResponse, RegisterResponse } from "@/types/api";

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  confirmPassword: string;
}

export async function login(input: LoginInput): Promise<LoginResponse> {
  return (await api.post<LoginResponse>("/auth/login", input)).data;
}

export async function register(input: RegisterInput): Promise<RegisterResponse> {
  return (await api.post<RegisterResponse>("/auth/register", input)).data;
}
