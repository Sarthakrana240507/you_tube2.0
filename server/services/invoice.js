import { randomInt } from "node:crypto";
import PDFDocument from "pdfkit";

export function generateInvoicePDF({ user, plan, amount, paymentId }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const rule = () => doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke().moveDown();

    doc.fillColor("#df0000").fontSize(25).text("YourTube Premium", { align: "center" });
    doc.fillColor("#444444").fontSize(10).text("OFFICIAL INVOICE", { align: "center" }).moveDown(2);
    doc.fillColor("#000000").fontSize(10);
    doc.text(`Date: ${new Date().toLocaleDateString("en-IN")}`);
    doc.text(`Invoice ID: INV-${randomInt(100000, 1000000)}`);
    doc.text(`Transaction: ${paymentId}`).moveDown();
    doc.fontSize(12).text("Bill To:", { underline: true });
    doc.fontSize(10).text(`Name: ${user.name || "Valued User"}`);
    doc.text(`Email: ${user.email}`).moveDown();
    rule();
    doc.fontSize(12).text("Subscription Details").moveDown();
    doc.fontSize(10).text(`Plan Tier: ${plan}`);
    // The built-in PDF fonts have no rupee glyph, so the currency code is written out.
    doc.text(`Amount Paid: INR ${amount}.00`);
    doc.text("Status: Paid").moveDown();
    rule();
    doc.fontSize(14).fillColor("#df0000").text(`Total Amount: INR ${amount}.00`, { align: "right" }).moveDown(5);
    doc.fillColor("#888888").fontSize(8).text("This is an automatically generated invoice.", { align: "center" });
    doc.end();
  });
}
