import CustomerForm from '../CustomerForm'

export const dynamic = 'force-dynamic'

export default function NewCustomer() {
  return (
    <>
      <h1 className="ph">Add customer</h1>
      <p className="cap">Saved straight into your customer book.</p>
      <CustomerForm init={{}} />
    </>
  )
}
