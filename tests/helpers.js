export function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    ended: false,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
}

export function mockReq({ method = "POST", body = {}, headers = {}, url = "/" } = {}) {
  return {
    method,
    body,
    url,
    headers: {
      origin: "https://report.awenenergy.com",
      "x-forwarded-for": "203.0.113.10",
      ...headers,
    },
    socket: { remoteAddress: "203.0.113.10" },
  };
}

export const VALID_INPUTS = {
  zipCode: "93720",
  monthlyBill: 260,
  squareFootage: "1,800–2,400 sq ft",
  homeAge: "1980–2000",
  solarStatus: "No solar",
  frustrations: ["The cost keeps going up"],
};

export const VALID_LEAD = {
  name: "TEST - ignore",
  email: "kaizen.ki.102@mail.grokbot.com",
  phone: "5592640188",
  zip_code: "93720",
  monthly_bill: 260,
  home_sqft: "1,800–2,400 sq ft",
  home_age: "1980–2000",
  solar_status: "No solar",
  frustrations: "The cost keeps going up",
  consent_methods: "email",
  consent_url: "https://report.awenenergy.com/",
  user_agent: "test",
};
