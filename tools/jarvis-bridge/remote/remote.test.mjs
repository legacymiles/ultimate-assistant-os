import { describe, expect, it } from "vitest";
import { isLanIp, parseHeaders, wsFrame, xml } from "./net.mjs";
import { hueSat, kasaDecrypt, kasaEncrypt, magicPacket } from "./drivers.mjs";

describe("jarvis remote helper", () => {
  it("only talks to home-network addresses", () => {
    expect(["192.168.1.4", "10.0.0.2", "172.20.1.1"].every(isLanIp)).toBe(true);
    expect(["8.8.8.8", "127.0.0.1", "172.32.0.1", "evil.test", "192.168.1.4.evil.test"].some(isLanIp)).toBe(false);
  });
  it("speaks Kasa's scramble both ways", () => {
    const text = '{"system":{"get_sysinfo":{}}}';
    expect(kasaEncrypt(text)[0]).toBe(0xd0);
    expect(kasaDecrypt(kasaEncrypt(text))).toBe(text);
  });
  it("reads discovery answers", () => {
    expect(parseHeaders("HTTP/1.1 200 OK\r\nLOCATION: http://192.168.1.5:8060/\r\n").location).toBe("http://192.168.1.5:8060/");
    expect(xml("<root><modelName>One &amp; SL</modelName></root>", "modelName")).toBe("One & SL");
  });
  it("builds TV messages and colours", () => {
    expect([...wsFrame("hi", Buffer.from([0, 0, 0, 0]))]).toEqual([0x81, 0x82, 0, 0, 0, 0, 104, 105]);
    expect(magicPacket("aa:bb:cc:dd:ee:ff")).toHaveLength(102);
    expect(hueSat("#0000ff")).toEqual([240, 100]);
  });
});
